package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func parseTask(t *testing.T, body string) taskInput {
	t.Helper()
	var in taskInput
	if err := json.Unmarshal([]byte(body), &in); err != nil {
		t.Fatalf("тестовый JSON не разобрался: %v", err)
	}
	return in
}

func TestTaskInput_Valid(t *testing.T) {
	in := parseTask(t, `{"title":"  Лаба 3  ","description":"сдать до пары","deadline":"2026-12-20T23:59:00Z","subject_name":" КПО "}`)
	if err := in.normalize(); err != nil {
		t.Fatalf("ожидали успех, получили: %v", err)
	}
	if in.Title != "Лаба 3" || in.SubjectName != "КПО" {
		t.Errorf("пробелы не обрезаны: %+v", in)
	}
	if in.Status != "planned" {
		t.Errorf("статус по умолчанию должен быть planned, получили %q", in.Status)
	}
}

// Главная причина, по которой раньше терялся предмет: поле subject_name не попадало в структуру.
func TestTaskInput_SubjectNameFromJSON(t *testing.T) {
	in := parseTask(t, `{"title":"x","deadline":"2026-12-20T23:59:00Z","subject_name":"Матан"}`)
	if in.SubjectName != "Матан" {
		t.Errorf("subject_name не разобрался: %+v", in)
	}
}

func TestTaskInput_Invalid(t *testing.T) {
	cases := []struct {
		name string
		body string
		want string
	}{
		{"пустое название", `{"title":"   ","deadline":"2026-12-20T23:59:00Z"}`, "title"},
		{"нет названия", `{"deadline":"2026-12-20T23:59:00Z"}`, "title"},
		{"нет дедлайна", `{"title":"x"}`, "deadline"},
		{"нулевой дедлайн", `{"title":"x","deadline":"0001-01-01T00:00:00Z"}`, "deadline"},
		{"неизвестный статус", `{"title":"x","deadline":"2026-12-20T23:59:00Z","status":"finished"}`, "status"},
		{"слишком длинное название", `{"title":"` + strings.Repeat("я", 201) + `","deadline":"2026-12-20T23:59:00Z"}`, "title"},
		{"слишком длинное описание", `{"title":"x","description":"` + strings.Repeat("я", 5001) + `","deadline":"2026-12-20T23:59:00Z"}`, "description"},
	}
	for _, c := range cases {
		in := parseTask(t, c.body)
		err := in.normalize()
		if err == nil {
			t.Errorf("%s: ожидали ошибку", c.name)
			continue
		}
		if !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: в ошибке %q нет %q", c.name, err.Error(), c.want)
		}
	}
}

func TestTaskInput_AllStatuses(t *testing.T) {
	for _, st := range []string{"planned", "in_progress", "done"} {
		in := parseTask(t, `{"title":"x","deadline":"2026-12-20T23:59:00Z","status":"`+st+`"}`)
		if err := in.normalize(); err != nil {
			t.Errorf("статус %s должен проходить: %v", st, err)
		}
	}
}

func TestTaskInput_DeadlineParsedAsTime(t *testing.T) {
	in := parseTask(t, `{"title":"x","deadline":"2026-12-20T23:59:00Z"}`)
	want := time.Date(2026, 12, 20, 23, 59, 0, 0, time.UTC)
	if in.Deadline == nil || !in.Deadline.Equal(want) {
		t.Errorf("дедлайн разобран неверно: %v", in.Deadline)
	}
}
