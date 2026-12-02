package repository

import (
	"context"
	"errors"
	"testing"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func TestAffiliateAccrueQuota_RechargeLimit(t *testing.T) {
	for _, tc := range []struct {
		name      string
		limit     int
		count     int
		duplicate bool
		freeze    int
		want      bool
	}{
		{"third top-up allowed", 3, 2, false, 0, true},
		{"fourth top-up blocked", 3, 3, false, 0, false},
		{"fifth top-up allowed frozen", 5, 4, false, 24, true},
		{"sixth top-up blocked", 5, 5, false, 0, false},
		{"historical allowance exhausted", 3, 9, false, 0, false},
		{"invalid zero cannot mean unlimited", 0, 3, false, 0, false},
		{"duplicate order cannot use another slot", 5, 1, true, 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			require.NoError(t, err)
			client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
			defer func() { _ = client.Close() }()
			repo := NewAffiliateRepository(client, db)
			mock.ExpectBegin()
			mock.ExpectQuery("SELECT user_id FROM user_affiliates .* FOR UPDATE").WithArgs(int64(1)).
				WillReturnRows(sqlmock.NewRows([]string{"user_id"}).AddRow(1))
			mock.ExpectQuery("SELECT COUNT\\(\\*\\), COALESCE\\(BOOL_OR").WithArgs(int64(1), int64(2), int64(42)).
				WillReturnRows(sqlmock.NewRows([]string{"count", "duplicate"}).AddRow(tc.count, tc.duplicate))
			if tc.want {
				mock.ExpectExec("UPDATE user_affiliates SET aff_").WithArgs(2.0, int64(1)).
					WillReturnResult(sqlmock.NewResult(0, 1))
				insert := mock.ExpectExec("INSERT INTO user_affiliate_ledger")
				if tc.freeze > 0 {
					insert.WithArgs(int64(1), 2.0, int64(2), int64(42), tc.freeze)
				} else {
					insert.WithArgs(int64(1), 2.0, int64(2), int64(42))
				}
				insert.WillReturnResult(sqlmock.NewResult(1, 1))
			}
			mock.ExpectCommit()
			orderID := int64(42)
			applied, err := repo.AccrueQuota(context.Background(), 1, 2, 2, tc.freeze, &orderID, tc.limit)
			require.NoError(t, err)
			require.Equal(t, tc.want, applied)
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}

func TestAffiliateAccrueQuota_CountFailureRollsBack(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	defer func() { _ = client.Close() }()
	repo := NewAffiliateRepository(client, db)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT user_id FROM user_affiliates .* FOR UPDATE").
		WillReturnRows(sqlmock.NewRows([]string{"user_id"}).AddRow(1))
	mock.ExpectQuery("SELECT COUNT\\(\\*\\), COALESCE\\(BOOL_OR").
		WithArgs(int64(1), int64(2), nil).WillReturnError(errors.New("ledger unavailable"))
	mock.ExpectRollback()
	applied, err := repo.AccrueQuota(context.Background(), 1, 2, 2, 0, nil, 3)
	require.ErrorContains(t, err, "ledger unavailable")
	require.False(t, applied)
	require.NoError(t, mock.ExpectationsWereMet())
}
