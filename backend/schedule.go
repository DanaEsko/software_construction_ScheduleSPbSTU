package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"sync"
	"time"
)

const (
	scheduleFreshTTL = 30 * time.Minute
	scheduleMaxTTL   = 7 * 24 * time.Hour
	cbFailureLimit   = 3
	cbResetTimeout   = 30 * time.Second
)

var errCircuitOpen = errors.New("circuit breaker is open")

type circuitBreaker struct {
	mu           sync.Mutex
	failures     int
	openUntil    time.Time
	failureLimit int
	resetTimeout time.Duration
}

func newCircuitBreaker(limit int, reset time.Duration) *circuitBreaker {
	return &circuitBreaker{
		failureLimit: limit,
		resetTimeout: reset,
	}
}

func (cb *circuitBreaker) allow() bool {
	cb.mu.Lock()
	defer cb.mu.Unlock()

	if cb.openUntil.IsZero() {
		return true
	}
	if time.Now().After(cb.openUntil) {
		cb.openUntil = time.Time{}
		cb.failures = 0
		return true
	}
	return false
}

func (cb *circuitBreaker) recordSuccess() {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	cb.failures = 0
	cb.openUntil = time.Time{}
}

func (cb *circuitBreaker) recordFailure() {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	cb.failures++
	if cb.failures >= cb.failureLimit {
		cb.openUntil = time.Now().Add(cb.resetTimeout)
	}
}

var ruzCircuitBreaker = newCircuitBreaker(cbFailureLimit, cbResetTimeout)

var fetchScheduleFromRuz = func(groupID, date string) ([]byte, error) {
	if !ruzCircuitBreaker.allow() {
		return nil, errCircuitOpen
	}

	url := fmt.Sprintf("%s/scheduler/%s?date=%s", ruzBaseURL, groupID, date)
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get(url)
	if err != nil {
		ruzCircuitBreaker.recordFailure()
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		ruzCircuitBreaker.recordFailure()
		return nil, fmt.Errorf("ruz api returned %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		ruzCircuitBreaker.recordFailure()
		return nil, err
	}
	if err := validateRuzPayload(body); err != nil {
		ruzCircuitBreaker.recordFailure()
		return nil, err
	}

	ruzCircuitBreaker.recordSuccess()
	return body, nil
}

func validateRuzPayload(body []byte) error {
	var obj map[string]json.RawMessage
	if err := json.Unmarshal(body, &obj); err != nil {
		return fmt.Errorf("ruz api returned invalid JSON: %w", err)
	}
	if raw, ok := obj["error"]; ok && bytes.Equal(bytes.TrimSpace(raw), []byte("true")) {
		return fmt.Errorf("ruz api returned an error payload")
	}
	return nil
}

func saveScheduleCache(groupID, weekStart string, data []byte) {
	if db == nil {
		return
	}
	wctx, wcancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer wcancel()

	if _, err := db.Exec(wctx, `
		INSERT INTO groups (id, name, faculty_id, faculty_name)
		VALUES ($1, 'Группа из РУЖ', 0, 'Не указан')
		ON CONFLICT (id) DO NOTHING`, groupID); err != nil {
		log.Printf("[SCHEDULE] ВНИМАНИЕ: не удалось создать запись группы: %v", err)
	}

	if _, err := db.Exec(wctx, `
		INSERT INTO schedule_cache (group_id, week_start, payload, fetched_at)
		VALUES ($1, $2, $3, NOW())
		ON CONFLICT (group_id, week_start) DO UPDATE SET payload = $3, fetched_at = NOW()`,
		groupID, weekStart, data); err != nil {
		log.Printf("[SCHEDULE] ВНИМАНИЕ: не удалось сохранить в кэш БД: %v", err)
	}
}

// GET /schedule?group_id=45608&date=2026-10-05
func scheduleHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}

	groupID := r.URL.Query().Get("group_id")
	dateStr := r.URL.Query().Get("date")

	log.Printf("[SCHEDULE] 1. Получен запрос: group_id=%s, date=%s", groupID, dateStr)

	if groupID == "" || dateStr == "" {
		log.Printf("[SCHEDULE] ОШИБКА: пустой group_id или date")
		writeError(w, http.StatusBadRequest, "validation_failed", "group_id and date are required")
		return
	}

	t, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		log.Printf("[SCHEDULE] ОШИБКА парсинга даты: %v", err)
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid date format")
		return
	}

	weekday := int(t.Weekday())
	if weekday == 0 {
		weekday = 7
	}
	weekStart := t.AddDate(0, 0, -(weekday - 1)).Format("2006-01-02")
	log.Printf("[SCHEDULE] 2. Вычисленная неделя начинается с: %s", weekStart)

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var payload []byte
	var fetchedAt time.Time
	cacheErr := db.QueryRow(ctx,
		`SELECT payload, fetched_at FROM schedule_cache WHERE group_id = $1 AND week_start = $2`,
		groupID, weekStart,
	).Scan(&payload, &fetchedAt)

	hasUsableFallback := false
	if cacheErr == nil {
		age := time.Since(fetchedAt)
		log.Printf("[SCHEDULE] 3. Найдено в кэше БД, возраст: %v", age)
		if age < scheduleFreshTTL {
			log.Printf("[SCHEDULE] 4. Кэш свежий, отдаём его")
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Cache-Status", "fresh")
			_, _ = w.Write(payload)
			return
		}
		if age < scheduleMaxTTL && len(payload) > 0 {
			hasUsableFallback = true
		}
	} else {
		log.Printf("[SCHEDULE] 3. В кэше БД не найдено (или ошибка БД: %v). Идём во внешний API.", cacheErr)
	}

	log.Printf("[SCHEDULE] 4. Запрашиваем актуальные данные у ruz...")
	data, fetchErr := fetchScheduleFromRuz(groupID, dateStr)
	if fetchErr != nil {
		log.Printf("[SCHEDULE] 5. ОШИБКА внешнего API: %v", fetchErr)
		if hasUsableFallback {
			log.Printf("[SCHEDULE] 6. FALLBACK: отдаём кэшированное расписание с предупреждением stale-error")
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("X-Cache-Status", "stale-error")
			_, _ = w.Write(payload)
			return
		}
		log.Printf("[SCHEDULE] 6. FALLBACK невозможен (кэш пуст или старше 7 суток). Возвращаем 503.")
		writeError(w, http.StatusServiceUnavailable, "external_api_error", "schedule service unavailable")
		return
	}

	log.Printf("[SCHEDULE] 5. Успешно получено из API! Сохраняем в кэш БД.")
	saveScheduleCache(groupID, weekStart, data)

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Cache-Status", "fresh")
	_, _ = w.Write(data)
}