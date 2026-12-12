package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type groupRef struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

const maxFullNameLen = 100

// normalizeFullName приводит ФИО к аккуратному виду: убирает лишние пробелы по краям и внутри.
// Пустое ФИО допустимо (поле необязательное).
func normalizeFullName(s string) (string, error) {
	name := strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(name) > maxFullNameLen {
		return "", errors.New("full_name is too long (max 100 characters)")
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return "", errors.New("full_name contains invalid characters")
		}
	}
	return name, nil
}

// GET /me — профиль: id, почта, ФИО и выбранная группа (или null, если группу ещё не выбирали).
func meHandler(w http.ResponseWriter, r *http.Request) {
	userID := currentUserID(r)
	resp := map[string]any{"user_id": userID, "email": "", "full_name": "", "group": nil}

	if db == nil {
		writeJSON(w, http.StatusOK, resp)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var email, fullName string
	var gid *int
	var gname *string
	err := db.QueryRow(ctx,
		`SELECT u.email, u.full_name, g.id, g.name
		 FROM users u LEFT JOIN groups g ON g.id = u.group_id
		 WHERE u.id = $1`,
		userID,
	).Scan(&email, &fullName, &gid, &gname)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusUnauthorized, "unauthorized", "user not found")
		return
	}
	if err != nil {
		log.Printf("select me error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "internal server error, please try again later")
		return
	}
	resp["email"] = email
	resp["full_name"] = fullName
	if gid != nil && gname != nil {
		resp["group"] = groupRef{ID: *gid, Name: *gname}
	}
	writeJSON(w, http.StatusOK, resp)
}

// PATCH /me {"full_name": "Иванов Иван Иванович"} — указать или изменить ФИО.
func updateMeHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "db_unavailable", "database is not connected")
		return
	}

	var req struct {
		FullName *string `json:"full_name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid JSON body")
		return
	}
	if req.FullName == nil {
		writeError(w, http.StatusBadRequest, "validation_failed", "full_name is required")
		return
	}
	name, err := normalizeFullName(*req.FullName)
	if err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", err.Error())
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var email, saved string
	err = db.QueryRow(ctx,
		`UPDATE users SET full_name = $1 WHERE id = $2 RETURNING email, full_name`,
		name, currentUserID(r),
	).Scan(&email, &saved)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusUnauthorized, "unauthorized", "user not found")
		return
	}
	if err != nil {
		log.Printf("update full_name error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "internal server error, please try again later")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"email": email, "full_name": saved})
}

// PUT /me/group {"group_id": 35376} — запомнить группу пользователя.
// Группа должна уже быть в справочнике: она попадает туда при поиске через /groups/search.
func setMyGroupHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "db_unavailable", "database is not connected")
		return
	}

	var req struct {
		GroupID int `json:"group_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "validation_failed", "invalid JSON body")
		return
	}
	if req.GroupID <= 0 {
		writeError(w, http.StatusBadRequest, "validation_failed", "group_id must be a positive number")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	var ref groupRef
	err := db.QueryRow(ctx, `
		UPDATE users SET group_id = g.id
		FROM groups g
		WHERE g.id = $1 AND users.id = $2
		RETURNING g.id, g.name`,
		req.GroupID, currentUserID(r),
	).Scan(&ref.ID, &ref.Name)
	if errors.Is(err, pgx.ErrNoRows) {
		// Ничего не обновилось: либо нет такой группы, либо нет самого пользователя
		// (например, токен остался от старой базы). Различаем, чтобы фронт понял, что делать.
		var userExists bool
		if qerr := db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id = $1)`, currentUserID(r)).Scan(&userExists); qerr == nil && !userExists {
			writeError(w, http.StatusUnauthorized, "unauthorized", "user not found, please log in again")
			return
		}
		writeError(w, http.StatusNotFound, "group_not_found", "group not found, search it first")
		return
	}
	if err != nil {
		log.Printf("update user group error: %v", err)
		writeError(w, http.StatusInternalServerError, "internal_error", "internal server error, please try again later")
		return
	}
	writeJSON(w, http.StatusOK, ref)
}
