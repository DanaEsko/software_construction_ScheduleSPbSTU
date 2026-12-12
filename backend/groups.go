package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
)

// Базовый адрес API ruz. Вынесен в переменную, чтобы в тестах подменять на httptest-сервер.
var ruzBaseURL = "https://ruz.spbstu.ru/api/v1/ruz"

const maxGroupSearchResults = 20

// groupDTO — группа в том виде, в котором её отдаёт наш API и хранит таблица groups.
type groupDTO struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	FacultyID   int    `json:"faculty_id"`
	FacultyName string `json:"faculty_name"`
}

// parseRuzGroups разбирает ответ ruz на поиск групп.
// Принимает и {"groups": [...]}, и просто массив [...], потому что точный формат
// мы не сверяли с живым ответом. Ответ {"error": true} считается ошибкой.
func parseRuzGroups(body []byte) ([]groupDTO, error) {
	type ruzGroup struct {
		ID      int    `json:"id"`
		Name    string `json:"name"`
		Faculty struct {
			ID   int    `json:"id"`
			Name string `json:"name"`
		} `json:"faculty"`
	}
	convert := func(in []ruzGroup) []groupDTO {
		out := make([]groupDTO, 0, len(in))
		for _, g := range in {
			if g.ID <= 0 || strings.TrimSpace(g.Name) == "" {
				continue
			}
			out = append(out, groupDTO{
				ID:          g.ID,
				Name:        strings.TrimSpace(g.Name),
				FacultyID:   g.Faculty.ID,
				FacultyName: g.Faculty.Name,
			})
		}
		return out
	}

	trimmed := bytes.TrimSpace(body)
	if len(trimmed) > 0 && trimmed[0] == '[' {
		var arr []ruzGroup
		if err := json.Unmarshal(trimmed, &arr); err != nil {
			return nil, fmt.Errorf("ruz groups: invalid JSON: %w", err)
		}
		return convert(arr), nil
	}

	var obj struct {
		Error  json.RawMessage `json:"error"`
		Groups []ruzGroup      `json:"groups"`
	}
	if err := json.Unmarshal(trimmed, &obj); err != nil {
		return nil, fmt.Errorf("ruz groups: invalid JSON: %w", err)
	}
	if bytes.Equal(bytes.TrimSpace(obj.Error), []byte("true")) {
		return nil, fmt.Errorf("ruz groups: error payload")
	}
	return convert(obj.Groups), nil
}

// searchGroupsInRuz ищет группы в ruz по номеру, например "5130904/40108".
// Переменная, а не функция, чтобы тесты могли её подменить.
var searchGroupsInRuz = func(q string) ([]groupDTO, error) {
	u := ruzBaseURL + "/search/groups?q=" + url.QueryEscape(q)
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get(u)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("ruz api returned %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	return parseRuzGroups(body)
}

// sortExactFirst ставит группу с точным совпадением номера в начало списка:
// иначе при обрезке до maxGroupSearchResults она могла бы отвалиться.
func sortExactFirst(groups []groupDTO, q string) []groupDTO {
	out := make([]groupDTO, 0, len(groups))
	for _, g := range groups {
		if strings.EqualFold(g.Name, q) {
			out = append(out, g)
		}
	}
	for _, g := range groups {
		if !strings.EqualFold(g.Name, q) {
			out = append(out, g)
		}
	}
	return out
}

// likePrefixPattern превращает строку в безопасный шаблон LIKE «начинается с ...».
func likePrefixPattern(q string) string {
	esc := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
	return esc + "%"
}

// saveGroups кладёт найденные группы в справочник. Заодно перезаписывает
// временные записи «Группа из РУЖ», которые создаёт обработчик расписания.
func saveGroups(groups []groupDTO) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for _, g := range groups {
		_, err := db.Exec(ctx, `
			INSERT INTO groups (id, name, faculty_id, faculty_name, synced_at)
			VALUES ($1, $2, $3, $4, NOW())
			ON CONFLICT (id) DO UPDATE
			SET name = EXCLUDED.name,
			    faculty_id = EXCLUDED.faculty_id,
			    faculty_name = EXCLUDED.faculty_name,
			    synced_at = NOW()`,
			g.ID, g.Name, g.FacultyID, g.FacultyName)
		if err != nil {
			log.Printf("[GROUPS] не удалось сохранить группу %d: %v", g.ID, err)
		}
	}
}

// searchGroupsLocal ищет по уже сохранённому справочнику — запасной вариант, когда ruz недоступен.
func searchGroupsLocal(ctx context.Context, q string) ([]groupDTO, error) {
	// faculty_id = 0 — временные записи без настоящего названия, их не показываем
	rows, err := db.Query(ctx, `
		SELECT id, name, faculty_id, faculty_name
		FROM groups
		WHERE name ILIKE $1 AND faculty_id <> 0
		ORDER BY name
		LIMIT $2`, likePrefixPattern(q), maxGroupSearchResults)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []groupDTO{}
	for rows.Next() {
		var g groupDTO
		if err := rows.Scan(&g.ID, &g.Name, &g.FacultyID, &g.FacultyName); err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

// GET /groups/search?q=5130904/40108
func searchGroupsHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "db_unavailable", "database is not connected")
		return
	}

	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if n := utf8.RuneCountInString(q); n < 3 || n > 50 {
		writeError(w, http.StatusBadRequest, "validation_failed", "q must be 3 to 50 characters")
		return
	}

	groups, err := searchGroupsInRuz(q)
	if err != nil {
		log.Printf("[GROUPS] ruz недоступен, ищем в локальном справочнике: %v", err)
		ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()
		groups, err = searchGroupsLocal(ctx, q)
		if err != nil {
			log.Printf("[GROUPS] локальный поиск не удался: %v", err)
			writeError(w, http.StatusServiceUnavailable, "external_api_error", "group search unavailable")
			return
		}
		w.Header().Set("X-Cache-Status", "stale-error")
	} else {
		groups = sortExactFirst(groups, q)
		if len(groups) > maxGroupSearchResults {
			groups = groups[:maxGroupSearchResults]
		}
		saveGroups(groups)
	}

	if groups == nil {
		groups = []groupDTO{}
	}
	writeJSON(w, http.StatusOK, groups)
}
