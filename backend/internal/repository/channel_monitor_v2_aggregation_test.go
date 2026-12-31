package repository

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/stretchr/testify/require"
)

func TestChannelMonitorV2ModelCheckKeyIDBadSettingIsIgnored(t *testing.T) {
	for _, test := range []struct {
		name      string
		raw       string
		queryErr  error
		wantKeyID int64
	}{
		{name: "valid", raw: `{"key_id": 42}`, wantKeyID: 42},
		{name: "empty", raw: ""},
		{name: "broken json", raw: "{"},
		{name: "non-positive", raw: `{"key_id": 0}`},
		{name: "read failure", queryErr: errors.New("settings unavailable")},
	} {
		t.Run(test.name, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			require.NoError(t, err)
			t.Cleanup(func() { _ = db.Close() })

			query := regexp.QuoteMeta("SELECT value FROM settings WHERE key = $1")
			expect := mock.ExpectQuery(query).WithArgs(channelMonitorV2ModelCheckSettingKey)
			if test.queryErr != nil {
				expect.WillReturnError(test.queryErr)
			} else {
				expect.WillReturnRows(sqlmock.NewRows([]string{"value"}).AddRow(test.raw))
			}
			require.Equal(t, test.wantKeyID, channelMonitorV2ModelCheckKeyID(context.Background(), db))
			require.NoError(t, mock.ExpectationsWereMet())
		})
	}
}

func TestChannelMonitorV2ModelCheckKeyIDMissingSettingIsIgnored(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	mock.ExpectQuery(regexp.QuoteMeta("SELECT value FROM settings WHERE key = $1")).
		WithArgs(channelMonitorV2ModelCheckSettingKey).
		WillReturnError(sql.ErrNoRows)

	require.Zero(t, channelMonitorV2ModelCheckKeyID(context.Background(), db))
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestChannelMonitorV2PublicAggregationsExcludeModelCheckKey(t *testing.T) {
	for _, test := range []struct {
		name  string
		query string
		alias string
	}{
		{name: "usage", query: channelMonitorV2UsageMetricsSQL, alias: "ul"},
		{name: "users", query: channelMonitorV2UserMetricsSQL, alias: "ul"},
		{name: "histogram", query: channelMonitorV2HistogramSQL, alias: "ul"},
	} {
		t.Run(test.name, func(t *testing.T) {
			require.Contains(t, test.query, "("+test.alias+".api_key_id IS DISTINCT FROM $3)")
		})
	}

	require.Contains(t, channelMonitorV2ErrorAggregationSQL, "(api_key_id IS DISTINCT FROM $3)")
	require.Contains(t, channelMonitorV2ErrorAggregationSQL, "(current_error.api_key_id IS DISTINCT FROM $3)")
}
