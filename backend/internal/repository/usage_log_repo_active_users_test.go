package repository

import (
	"context"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestUsageLogRepositoryListActiveUsersSince(t *testing.T) {
	db, mock := newSQLMock(t)
	repo := &usageLogRepository{sql: db}
	since := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	last := since.Add(3 * time.Minute)
	mock.ExpectQuery(`SELECT user_id, MAX\(created_at\) AS last_call_at`).
		WithArgs(since, 1000).
		WillReturnRows(sqlmock.NewRows([]string{"user_id", "last_call_at"}).AddRow(int64(7), last).AddRow(int64(3), since))

	got, err := repo.ListActiveUsersSince(context.Background(), since, 0)
	require.NoError(t, err)
	require.Equal(t, []service.ActiveUser{{UserID: 7, LastCallAt: last}, {UserID: 3, LastCallAt: since}}, got)
	require.NoError(t, mock.ExpectationsWereMet())
}
