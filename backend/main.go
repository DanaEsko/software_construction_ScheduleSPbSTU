package main

import (
	"log"
	"net/http"
	"os"
)

func main() {
	log.SetOutput(os.Stdout)
	connectDB()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", healthHandler)
	mux.HandleFunc("POST /auth/register", registerHandler)
	mux.HandleFunc("POST /auth/login", loginHandler)
	mux.HandleFunc("GET /me", authMiddleware(meHandler))
	mux.HandleFunc("PATCH /me", authMiddleware(updateMeHandler))
	mux.HandleFunc("PUT /me/group", authMiddleware(setMyGroupHandler))
	mux.HandleFunc("GET /groups/search", authMiddleware(searchGroupsHandler))
	mux.HandleFunc("GET /faculties", authMiddleware(getFacultiesHandler))
	mux.HandleFunc("GET /faculties/{id}/groups", authMiddleware(getFacultyGroupsHandler))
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

	port := getEnv("PORT", "8080")
	handler := loggingMiddleware(corsMiddleware(mux))

	log.Printf("server started on port %s", port)
	log.Fatal(http.ListenAndServe(":"+port, handler))
}