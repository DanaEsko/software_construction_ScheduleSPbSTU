package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"time"
)

// GET /dashboard — ближайшие пары, ближайшие дедлайны задач и последние заметки.
func dashboardHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var groupID *int
	if err := db.QueryRow(ctx, `SELECT group_id FROM users WHERE id = $1`, userID).Scan(&groupID); err != nil {
		log.Printf("dashboard user query error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}

	var schedulePayload json.RawMessage
	if groupID != nil {
		var raw []byte
		err := db.QueryRow(ctx, `
			SELECT payload FROM schedule_cache
			WHERE group_id = $1
			ORDER BY week_start DESC LIMIT 1`, *groupID).Scan(&raw)
		if err == nil && len(raw) > 0 {
			schedulePayload = json.RawMessage(raw)
		}
	}

	taskRows, err := db.Query(ctx, `
		SELECT id, title, description, deadline, status, subject_name
		FROM tasks
		WHERE user_id = $1 AND status <> 'done'
		ORDER BY deadline ASC NULLS LAST, id ASC
		LIMIT 5`, userID)
	if err != nil {
		log.Printf("dashboard tasks query error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	defer taskRows.Close()

	upcomingTasks := []map[string]any{}
	for taskRows.Next() {
		var id int64
		var title, desc, status, subject string
		var deadline *time.Time
		if err := taskRows.Scan(&id, &title, &desc, &deadline, &status, &subject); err != nil {
			writeError(w, http.StatusInternalServerError, "internal_error", "db error")
			return
		}
		upcomingTasks = append(upcomingTasks, map[string]any{
			"id":           id,
			"title":        title,
			"description":  desc,
			"deadline":     deadline,
			"status":       status,
			"subject_name": subject,
		})
	}

	noteRows, err := db.Query(ctx, `
		SELECT id, title, body, subject_name
		FROM notes
		WHERE user_id = $1
		ORDER BY updated_at DESC, id DESC
		LIMIT 5`, userID)
	if err != nil {
		log.Printf("dashboard notes query error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	defer noteRows.Close()

	recentNotes := []map[string]any{}
	for noteRows.Next() {
		var id int64
		var title, body, subject string
		if err := noteRows.Scan(&id, &title, &body, &subject); err != nil {
			writeError(w, http.StatusInternalServerError, "internal_error", "db error")
			return
		}
		recentNotes = append(recentNotes, map[string]any{
			"id":           id,
			"title":        title,
			"body":         body,
			"subject_name": subject,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"group_id":       groupID,
		"schedule":       schedulePayload,
		"upcoming_tasks": upcomingTasks,
		"recent_notes":   recentNotes,
	})
}