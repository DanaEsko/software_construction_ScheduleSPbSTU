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

type noteInput struct {
	Title       string  `json:"title"`
	Body        string  `json:"body"`
	SubjectName string  `json:"subject_name"`
	LessonDate  *string `json:"lesson_date"`
	LessonStart *string `json:"lesson_start"`
}

type notePatchInput struct {
	Title       *string `json:"title"`
	Body        *string `json:"body"`
	SubjectName *string `json:"subject_name"`
	LessonDate  *string `json:"lesson_date"`
	LessonStart *string `json:"lesson_start"`
}

func (in *noteInput) normalize() error {
	in.Title = strings.TrimSpace(in.Title)
	in.Body = strings.TrimSpace(in.Body)
	in.SubjectName = strings.TrimSpace(in.SubjectName)

	if in.Title == "" {
		return errors.New("title is required")
	}
	if utf8.RuneCountInString(in.Title) > 200 {
		return errors.New("title is too long")
	}
	if utf8.RuneCountInString(in.Body) > 20000 {
		return errors.New("body is too long")
	}
	return nil
}

func parseNoteID(r *http.Request) (int64, error) {
	raw := strings.TrimSpace(r.PathValue("id"))
	if raw == "" {
		raw = strings.TrimPrefix(r.URL.Path, "/notes/")
		raw = strings.Trim(raw, "/")
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("invalid note id")
	}
	return id, nil
}

// GET /notes?q=...
func getNotesHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)
	query := strings.TrimSpace(r.URL.Query().Get("q"))

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	sqlQuery := `
		SELECT id, title, body, subject_name,
		       TO_CHAR(lesson_date, 'YYYY-MM-DD'),
		       TO_CHAR(lesson_start, 'HH24:MI')
		FROM notes WHERE user_id = $1`
	args := []any{userID}
	if query != "" {
		sqlQuery += ` AND tsv @@ plainto_tsquery('russian', $2) ORDER BY created_at DESC`
		args = append(args, query)
	} else {
		sqlQuery += ` ORDER BY updated_at DESC, id DESC`
	}

	rows, err := db.Query(ctx, sqlQuery, args...)
	if err != nil {
		log.Printf("select notes error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	defer rows.Close()

	notes := []map[string]any{}
	for rows.Next() {
		var id int64
		var title, body, subject string
		var lessonDate, lessonStart *string
		if err := rows.Scan(&id, &title, &body, &subject, &lessonDate, &lessonStart); err != nil {
			log.Printf("scan note error: %v", err)
			writeError(w, http.StatusInternalServerError, "internal_error", "db error")
			return
		}
		notes = append(notes, map[string]any{
			"id":           id,
			"title":        title,
			"body":         body,
			"subject_name": subject,
			"lesson_date":  lessonDate,
			"lesson_start": lessonStart,
		})
	}
	if err := rows.Err(); err != nil {
		log.Printf("iterate notes error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	writeJSON(w, http.StatusOK, notes)
}

// POST /notes
func createNoteHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)

	var req noteInput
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

	var noteID int64
	err := db.QueryRow(ctx, `
		INSERT INTO notes (user_id, title, body, subject_name, lesson_date, lesson_start)
		VALUES ($1, $2, $3, $4, NULLIF($5, '')::date, NULLIF($6, '')::time)
		RETURNING id`,
		userID, req.Title, req.Body, req.SubjectName, derefStr(req.LessonDate), derefStr(req.LessonStart)).Scan(&noteID)
	if err != nil {
		log.Printf("insert note error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": noteID})
}

// PATCH /notes/{id}
func updateNoteHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)
	noteID, err := parseNoteID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", err.Error())
		return
	}

	var patch notePatchInput
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid JSON")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var title, body, subject string
	var lessonDate, lessonStart *string
	err = db.QueryRow(ctx, `
		SELECT title, body, subject_name,
		       TO_CHAR(lesson_date, 'YYYY-MM-DD'),
		       TO_CHAR(lesson_start, 'HH24:MI')
		FROM notes WHERE id = $1 AND user_id = $2`,
		noteID, userID).Scan(&title, &body, &subject, &lessonDate, &lessonStart)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found", "note not found")
		return
	}
	if err != nil {
		log.Printf("select note for update error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}

	if patch.Title != nil {
		t := strings.TrimSpace(*patch.Title)
		if t == "" || utf8.RuneCountInString(t) > 200 {
			writeError(w, http.StatusBadRequest, "validation_failed", "invalid title")
			return
		}
		title = t
	}
	if patch.Body != nil {
		b := strings.TrimSpace(*patch.Body)
		if utf8.RuneCountInString(b) > 20000 {
			writeError(w, http.StatusBadRequest, "validation_failed", "body is too long")
			return
		}
		body = b
	}
	if patch.SubjectName != nil {
		subject = strings.TrimSpace(*patch.SubjectName)
	}
	if patch.LessonDate != nil {
		s := strings.TrimSpace(*patch.LessonDate)
		if s == "" {
			lessonDate = nil
		} else {
			lessonDate = &s
		}
	}
	if patch.LessonStart != nil {
		s := strings.TrimSpace(*patch.LessonStart)
		if s == "" {
			lessonStart = nil
		} else {
			lessonStart = &s
		}
	}

	err = db.QueryRow(ctx, `
		UPDATE notes
		SET title = $1, body = $2, subject_name = $3,
		    lesson_date = NULLIF($4, '')::date,
		    lesson_start = NULLIF($5, '')::time,
		    updated_at = NOW()
		WHERE id = $6 AND user_id = $7
		RETURNING id, title, body, subject_name,
		          TO_CHAR(lesson_date, 'YYYY-MM-DD'),
		          TO_CHAR(lesson_start, 'HH24:MI')`,
		title, body, subject, derefStr(lessonDate), derefStr(lessonStart), noteID, userID).
		Scan(&noteID, &title, &body, &subject, &lessonDate, &lessonStart)
	if err != nil {
		log.Printf("update note error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":           noteID,
		"title":        title,
		"body":         body,
		"subject_name": subject,
		"lesson_date":  lessonDate,
		"lesson_start": lessonStart,
	})
}

// DELETE /notes/{id}
func deleteNoteHandler(w http.ResponseWriter, r *http.Request) {
	if !requireDB(w) {
		return
	}
	userID := currentUserID(r)
	noteID, err := parseNoteID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", err.Error())
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	tag, err := db.Exec(ctx, `DELETE FROM notes WHERE id = $1 AND user_id = $2`, noteID, userID)
	if err != nil {
		log.Printf("delete note error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "db error")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "not_found", "note not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func derefStr(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}