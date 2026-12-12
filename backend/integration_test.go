package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCORSMiddleware_ExposesCacheStatus(t *testing.T) {
	inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Cache-Status", "stale-error")
		w.WriteHeader(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodGet, "/schedule", nil)
	rec := httptest.NewRecorder()
	corsMiddleware(inner).ServeHTTP(rec, req)

	if rec.Header().Get("Access-Control-Expose-Headers") != "X-Cache-Status" {
		t.Fatalf("expected Access-Control-Expose-Headers to be X-Cache-Status, got %q",
			rec.Header().Get("Access-Control-Expose-Headers"))
	}
	if rec.Header().Get("X-Cache-Status") != "stale-error" {
		t.Fatalf("expected X-Cache-Status stale-error, got %q", rec.Header().Get("X-Cache-Status"))
	}
}

func TestHandlers_NilDBReturns503(t *testing.T) {
	prevDB := db
	db = nil
	defer func() { db = prevDB }()

	req := httptest.NewRequest(http.MethodGet, "/schedule?group_id=45608&date=2026-10-05", nil)
	rec := httptest.NewRecorder()
	scheduleHandler(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when db is nil, got %d", rec.Code)
	}
}

func TestCircuitBreaker_TripsAndRecovers(t *testing.T) {
	cb := newCircuitBreaker(2, 50*time.Millisecond)
	if !cb.allow() {
		t.Fatal("expected circuit breaker to start closed")
	}
	cb.recordFailure()
	cb.recordFailure()
	if cb.allow() {
		t.Fatal("expected circuit breaker to open after 2 failures")
	}

	time.Sleep(60 * time.Millisecond)
	if !cb.allow() {
		t.Fatal("expected circuit breaker to allow retry after timeout")
	}
}

func newTestAppRouter() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", healthHandler)
	mux.HandleFunc("POST /auth/register", registerHandler)
	mux.HandleFunc("POST /auth/login", loginHandler)
	mux.HandleFunc("GET /me", authMiddleware(meHandler))
	mux.HandleFunc("PUT /me/group", authMiddleware(setMyGroupHandler))
	mux.HandleFunc("GET /groups/search", authMiddleware(searchGroupsHandler))
	mux.HandleFunc("GET /dashboard", authMiddleware(dashboardHandler))
	mux.HandleFunc("GET /schedule", authMiddleware(scheduleHandler))
	mux.HandleFunc("GET /tasks", authMiddleware(getTasksHandler))
	mux.HandleFunc("POST /tasks", authMiddleware(createTaskHandler))
	mux.HandleFunc("PATCH /tasks/{id}", authMiddleware(updateTaskHandler))
	mux.HandleFunc("DELETE /tasks/{id}", authMiddleware(deleteTaskHandler))
	mux.HandleFunc("GET /notes", authMiddleware(getNotesHandler))
	mux.HandleFunc("POST /notes", authMiddleware(createNoteHandler))
	mux.HandleFunc("PATCH /notes/{id}", authMiddleware(updateNoteHandler))
	mux.HandleFunc("DELETE /notes/{id}", authMiddleware(deleteNoteHandler))
	return mux
}

// TestFullUserFlowE2E проверяет сквозной сценарий на реальной PostgreSQL и подставном ruz:
// регистрация -> вход -> создание задачи -> смена статуса -> проверка в списке -> запрос расписания.
func TestFullUserFlowE2E(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL or DATABASE_URL is not set; skipping PostgreSQL E2E test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	testPool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("failed to connect to postgres: %v", err)
	}
	defer testPool.Close()
	if err := testPool.Ping(ctx); err != nil {
		t.Fatalf("failed to ping postgres: %v", err)
	}

	prevDB := db
	db = testPool
	defer func() { db = prevDB }()

	// Подставной сервер ruz
	mockRuzSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"days":[{"lessons":[{"subject":"КПО","auditory":"302"}]}]}`))
	}))
	defer mockRuzSrv.Close()

	prevFetch := fetchScheduleFromRuz
	fetchScheduleFromRuz = func(groupID, date string) ([]byte, error) {
		resp, err := http.Get(mockRuzSrv.URL + "/scheduler/" + groupID + "?date=" + date)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		var buf bytes.Buffer
		_, _ = buf.ReadFrom(resp.Body)
		return buf.Bytes(), nil
	}
	defer func() { fetchScheduleFromRuz = prevFetch }()

	srv := httptest.NewServer(loggingMiddleware(corsMiddleware(newTestAppRouter())))
	defer srv.Close()

	email := fmt.Sprintf("e2e_%d@example.com", time.Now().UnixNano())
	password := "SecretPass123!"

	defer func() {
		_, _ = testPool.Exec(context.Background(), `DELETE FROM users WHERE email = $1`, email)
	}()

	// 1. Регистрация
	regBody, _ := json.Marshal(map[string]string{
		"email":    email,
		"password": password,
	})
	regResp, err := http.Post(srv.URL+"/auth/register", "application/json", bytes.NewReader(regBody))
	if err != nil {
		t.Fatalf("register request failed: %v", err)
	}
	regResp.Body.Close()
	if regResp.StatusCode != http.StatusCreated && regResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 201 or 200 on register, got %d", regResp.StatusCode)
	}

	// 2. Вход
	loginResp, err := http.Post(srv.URL+"/auth/login", "application/json", bytes.NewReader(regBody))
	if err != nil {
		t.Fatalf("login request failed: %v", err)
	}
	defer loginResp.Body.Close()
	if loginResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on login, got %d", loginResp.StatusCode)
	}

	var loginData map[string]any
	if err := json.NewDecoder(loginResp.Body).Decode(&loginData); err != nil {
		t.Fatalf("failed to decode login response: %v", err)
	}
	token, _ := loginData["token"].(string)
	if token == "" {
		if tkn, ok := loginData["access_token"].(string); ok {
			token = tkn
		}
	}
	if token == "" {
		t.Fatalf("token not found in login response: %v", loginData)
	}

	authReq := func(method, path string, body []byte) *http.Response {
		var rdr *bytes.Reader
		if body != nil {
			rdr = bytes.NewReader(body)
		} else {
			rdr = bytes.NewReader(nil)
		}
		req, err := http.NewRequest(method, srv.URL+path, rdr)
		if err != nil {
			t.Fatalf("build request %s %s failed: %v", method, path, err)
		}
		req.Header.Set("Authorization", "Bearer "+token)
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("do request %s %s failed: %v", method, path, err)
		}
		return resp
	}

	// 3. Создание задачи
	createPayload, _ := json.Marshal(map[string]any{
		"title":        "Лабораторная по КПО",
		"description":  "Сделать E2E тест",
		"deadline":     time.Now().UTC().Add(48 * time.Hour).Format(time.RFC3339),
		"status":       "planned",
		"subject_name": "КПО",
	})
	createResp := authReq(http.MethodPost, "/tasks", createPayload)
	defer createResp.Body.Close()
	if createResp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 on create task, got %d", createResp.StatusCode)
	}

	var createdTask struct {
		ID int64 `json:"id"`
	}
	if err := json.NewDecoder(createResp.Body).Decode(&createdTask); err != nil || createdTask.ID == 0 {
		t.Fatalf("invalid create task response: %v", err)
	}

	// 4. Смена статуса задачи
	patchPayload, _ := json.Marshal(map[string]string{"status": "done"})
	patchResp := authReq(http.MethodPatch, fmt.Sprintf("/tasks/%d", createdTask.ID), patchPayload)
	defer patchResp.Body.Close()
	if patchResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on PATCH /tasks/%d, got %d", createdTask.ID, patchResp.StatusCode)
	}

	// 5. Проверка статуса в списке задач
	listResp := authReq(http.MethodGet, "/tasks", nil)
	defer listResp.Body.Close()
	if listResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on GET /tasks, got %d", listResp.StatusCode)
	}

	var tasksList []map[string]any
	if err := json.NewDecoder(listResp.Body).Decode(&tasksList); err != nil {
		t.Fatalf("failed to decode GET /tasks: %v", err)
	}

	foundDone := false
	for _, item := range tasksList {
		if int64(item["id"].(float64)) == createdTask.ID && item["status"] == "done" {
			foundDone = true
			break
		}
	}
	if !foundDone {
		t.Fatalf("expected task %d with status 'done' in GET /tasks response: %v", createdTask.ID, tasksList)
	}

	// 6. Проверка расписания через подставной ruz
	schedResp := authReq(http.MethodGet, "/schedule?group_id=45608&date=2026-10-05", nil)
	defer schedResp.Body.Close()
	if schedResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on GET /schedule, got %d", schedResp.StatusCode)
	}
	_, _ = testPool.Exec(context.Background(), `DELETE FROM schedule_cache WHERE group_id = 45608`)
	_, _ = testPool.Exec(context.Background(), `DELETE FROM groups WHERE id = 45608`)
}