package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const (
	maxTaskTitleLen       = 200
	maxTaskDescriptionLen = 5000
	maxTaskSubjectLen     = 100
)

var validTaskStatuses = map[string]bool{"planned": true, "in_progress": true, "done": true}

type taskInput struct {
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Deadline    *time.Time `json:"deadline"`
	Status      string     `json:"status"`
	SubjectName string     `json:"subject_name"`
}

type taskPatchInput struct {
	Title       *string    `json:"title"`
	Description *string    `json:"description"`
	Deadline    *time.Time `json:"deadline"`
	Status      *string    `json:"status"`
	SubjectName *string    `json:"subject_name"`
}

func (in *taskInput) normalize() error {
	in.Title = strings.TrimSpace(in.Title)
	in.Description = strings.TrimSpace(in.Description)
	in.SubjectName = strings.TrimSpace(in.SubjectName)
	in.Status = strings.TrimSpace(in.Status)

	if in.Title == "" {
		return errors.New("title is required")
	}
	if utf8.RuneCountInString(in.Title) > maxTaskTitleLen {
		return errors.New("title is too long (max 200 characters)")
	}
	if utf8.RuneCountInString(in.Description) > maxTaskDescriptionLen {
		return errors.New("description is too long (max 5000 characters)")
	}
	if utf8.RuneCountInString(in.SubjectName) > maxTaskSubjectLen {
		return errors.New("subject_name is too long (max 100 characters)")
	}
	if in.Deadline == nil || in.Deadline.IsZero() {
		return errors.New("deadline is required (RFC 3339, e.g. 2026-12-20T23:59:00Z)")
	}
	if in.Status == "" {
		in.Status = "planned"
	}
	if !validTaskStatuses[in.Status] {
		return errors.New("status must be one of: planned, in_progress, done")
	}
	return nil
}

func parseTaskID(r *http.Request) (int64, error) {
	raw := strings.TrimSpace(r.PathValue("id"))
	if raw == "" {
		raw = strings.TrimPrefix(r.URL.Path, "/tasks/")
		raw = strings.Trim(raw, "/")
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("invalid task id")
	}
	return id, nil
}

// GET /tasks
func getTasksHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	rows, err := db.Query(ctx, `
		SELECT id, title, description, deadline, status, subject_name
		FROM tasks
		WHERE user_id = $1
		ORDER BY (status = 'done'), deadline ASC NULLS LAST, id`, userID)
	if err != nil {
		log.Printf("select tasks error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	defer rows.Close()

	tasks := []map[string]any{}
	for rows.Next() {
		var id int64
		var title, desc, status, subject string
		var deadline *time.Time
		if err := rows.Scan(&id, &title, &desc, &deadline, &status, &subject); err != nil {
			log.Printf("scan task error: %v", err)
			writeError(w, http.StatusInternalServerError, "internal_error", "db error")
			return
		}
		tasks = append(tasks, map[string]any{
			"id":           id,
			"title":        title,
			"description":  desc,
			"deadline":     deadline,
			"status":       status,
			"subject_name": subject,
		})
	}
	if err := rows.Err(); err != nil {
		log.Printf("iterate tasks error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	writeJSON(w, http.StatusOK, tasks)
}

// POST /tasks
func createTaskHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)

	var req taskInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid JSON")
		return
	}
	if err := req.normalize(); err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", err.Error())
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var taskID int64
	err := db.QueryRow(ctx, `
		INSERT INTO tasks (user_id, title, description, deadline, status, subject_name)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id`,
		userID, req.Title, req.Description, *req.Deadline, req.Status, req.SubjectName).Scan(&taskID)
	if err != nil {
		log.Printf("insert task error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": taskID})
}

// PATCH /tasks/{id}
func updateTaskHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)
	taskID, err := parseTaskID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", err.Error())
		return
	}

	var patch taskPatchInput
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid JSON")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var title, desc, status, subject string
	var deadline *time.Time
	err = db.QueryRow(ctx, `
		SELECT title, description, deadline, status, subject_name
		FROM tasks WHERE id = $1 AND user_id = $2`,
		taskID, userID).Scan(&title, &desc, &deadline, &status, &subject)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found", "task not found")
		return
	}
	if err != nil {
		log.Printf("select task for update error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}

	if patch.Title != nil {
		v := strings.TrimSpace(*patch.Title)
		if v == "" || utf8.RuneCountInString(v) > maxTaskTitleLen {
			writeError(w, http.StatusBadRequest, "validation_failed", "invalid title")
			return
		}
		title = v
	}
	if patch.Description != nil {
		v := strings.TrimSpace(*patch.Description)
		if utf8.RuneCountInString(v) > maxTaskDescriptionLen {
			writeError(w, http.StatusBadRequest, "validation_failed", "description is too long")
			return
		}
		desc = v
	}
	if patch.SubjectName != nil {
		v := strings.TrimSpace(*patch.SubjectName)
		if utf8.RuneCountInString(v) > maxTaskSubjectLen {
			writeError(w, http.StatusBadRequest, "validation_failed", "subject_name is too long")
			return
		}
		subject = v
	}
	if patch.Deadline != nil {
		if patch.Deadline.IsZero() {
			writeError(w, http.StatusBadRequest, "validation_failed", "invalid deadline")
			return
		}
		deadline = patch.Deadline
	}
	if patch.Status != nil {
		s := strings.TrimSpace(*patch.Status)
		if !validTaskStatuses[s] {
			writeError(w, http.StatusBadRequest, "validation_failed", "status must be one of: planned, in_progress, done")
			return
		}
		status = s
	}

	err = db.QueryRow(ctx, `
		UPDATE tasks
		SET title = $1, description = $2, deadline = $3, status = $4, subject_name = $5, updated_at = NOW()
		WHERE id = $6 AND user_id = $7
		RETURNING id, title, description, deadline, status, subject_name`,
		title, desc, deadline, status, subject, taskID, userID).
		Scan(&taskID, &title, &desc, &deadline, &status, &subject)
	if err != nil {
		log.Printf("update task error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":           taskID,
		"title":        title,
		"description":  desc,
		"deadline":     deadline,
		"status":       status,
		"subject_name": subject,
	})
}

// DELETE /tasks/{id}
func deleteTaskHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)
	taskID, err := parseTaskID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", err.Error())
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	tag, err := db.Exec(ctx, `DELETE FROM tasks WHERE id = $1 AND user_id = $2`, taskID, userID)
	if err != nil {
		log.Printf("delete task error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "not_found", "task not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}