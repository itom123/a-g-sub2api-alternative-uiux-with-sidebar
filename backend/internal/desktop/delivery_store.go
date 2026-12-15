package desktop

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	dbent "github.com/Wei-Shaw/sub2api/ent"
)

const deliveryColumns = "id,secret_hash,request_hash,grant_id,owner_id,phase,ack_deadline,grant_expires,ticket,profile,grant_payload,key_ids,cleanup_pending,created_at,updated_at,retain_until"

func scanDelivery(rows *sql.Rows) (*deliveryRecord, error) {
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return nil, err
		}
		return nil, nil
	}
	r := &deliveryRecord{}
	var ticketRaw, profileRaw, grantRaw, idsRaw []byte
	err := rows.Scan(&r.ID, &r.SecretHash, &r.RequestHash, &r.GrantID, &r.OwnerID, &r.Phase, &r.AckDeadline, &r.GrantExpires,
		&ticketRaw, &profileRaw, &grantRaw, &idsRaw, &r.Cleanup, &r.Created, &r.Updated, &r.RetainUntil)
	if err != nil {
		return nil, err
	}
	for _, item := range []struct {
		raw    []byte
		target any
	}{{ticketRaw, &r.Ticket}, {profileRaw, &r.Profile}, {idsRaw, &r.KeyIDs}} {
		if err = json.Unmarshal(item.raw, item.target); err != nil {
			return nil, err
		}
	}
	if len(grantRaw) > 0 {
		if err = json.Unmarshal(grantRaw, &r.Grant); err != nil {
			return nil, err
		}
	}
	return r, rows.Err()
}
func deliveryLoad(ctx context.Context, client *dbent.Client, id string, lock bool) (*deliveryRecord, error) {
	suffix := ""
	if lock {
		suffix = " FOR UPDATE"
	}
	rows, err := client.QueryContext(ctx, "SELECT "+deliveryColumns+" FROM desktop_delivery_receipts WHERE id=$1"+suffix, id)
	if err != nil {
		return nil, err
	}
	return scanDelivery(rows)
}
func deliverySave(ctx context.Context, client *dbent.Client, r *deliveryRecord, insert bool) error {
	ticketRaw, err := json.Marshal(r.Ticket)
	if err != nil {
		return err
	}
	profileRaw, err := json.Marshal(r.Profile)
	if err != nil {
		return err
	}
	grantRaw, err := json.Marshal(r.Grant)
	if err != nil {
		return err
	}
	idsRaw, err := json.Marshal(r.KeyIDs)
	if err != nil {
		return err
	}
	args := []any{r.ID, r.SecretHash, r.RequestHash, r.GrantID, r.OwnerID, r.Phase, r.AckDeadline, r.GrantExpires,
		string(ticketRaw), string(profileRaw), string(grantRaw), string(idsRaw), r.Cleanup, r.Created, r.Updated, r.RetainUntil}
	query := "INSERT INTO desktop_delivery_receipts(" + deliveryColumns + ") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)"
	if !insert {
		query = "UPDATE desktop_delivery_receipts SET secret_hash=$2,request_hash=$3,grant_id=$4,owner_id=$5,phase=$6,ack_deadline=$7,grant_expires=$8,ticket=$9,profile=$10,grant_payload=$11,key_ids=$12,cleanup_pending=$13,created_at=$14,updated_at=$15,retain_until=$16 WHERE id=$1"
	}
	result, err := client.ExecContext(ctx, query, args...)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return deliveryUnknown
	}
	return nil
}
func (s *DeliveryStore) with(ctx context.Context, id string, fn func(context.Context, *dbent.Client, *deliveryRecord) error) error {
	if s == nil || s.client == nil {
		return deliveryUnavailable
	}
	tx, err := s.client.Tx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	ctx = dbent.NewTxContext(ctx, tx)
	client := tx.Client()
	if _, err = client.ExecContext(ctx, "SET LOCAL lock_timeout='4s'"); err != nil {
		return err
	}
	if _, err = client.ExecContext(ctx, "SET LOCAL statement_timeout='5s'"); err != nil {
		return err
	}
	if _, err = client.ExecContext(ctx, "SELECT pg_advisory_xact_lock(hashtextextended('desktop-delivery-v1:'||$1,0))", id); err != nil {
		return err
	}
	r, err := deliveryLoad(ctx, client, id, true)
	if err != nil {
		return err
	}
	if err = fn(ctx, client, r); err != nil {
		return err
	}
	return tx.Commit()
}
func (s *DeliveryStore) schemaReady(ctx context.Context, forIssuance bool) bool {
	if s == nil || s.client == nil {
		return false
	}
	query := "SELECT to_regclass('desktop_delivery_receipts') IS NOT NULL"
	if forIssuance {
		query += " AND to_regclass('desktop_issued_keys') IS NOT NULL"
	}
	rows, err := s.client.QueryContext(ctx, query)
	if err != nil {
		return false
	}
	defer func() { _ = rows.Close() }()
	var ready bool
	return rows.Next() && rows.Scan(&ready) == nil && ready
}
func (b *Broker) DeliveryReady(ctx context.Context) bool {
	return b.deliveries != nil && b.deliveries.enabled && b.deliveries.schemaReady(ctx, true)
}
func (s *DeliveryStore) validateActive(ctx context.Context, g grant) error {
	if s == nil || s.client == nil {
		return errInvalid
	}
	rows, err := s.client.QueryContext(ctx, "SELECT 1 FROM desktop_delivery_receipts WHERE id=$1 AND grant_id=$2 AND owner_id=$3 AND phase='active' AND grant_expires>$4 AND (grant_payload->>'KeyID')::bigint=$5",
		g.DeliveryID, g.DeliveryGrantID, g.UserID, s.clock(), g.KeyID)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		return errInvalid
	}
	return rows.Err()
}
func deliveryOwnerLock(ctx context.Context, client *dbent.Client, owner int64) error {
	rows, err := client.QueryContext(ctx, "SELECT id FROM users WHERE id=$1 FOR UPDATE", owner)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		return errInvalid
	}
	return rows.Err()
}
func deliveryPendingCount(ctx context.Context, client *dbent.Client, owner, now int64) (int, error) {
	rows, err := client.QueryContext(ctx, "SELECT COUNT(*) FROM desktop_delivery_receipts WHERE owner_id=$1 AND phase IN ('pending','activating') AND ack_deadline>$2", owner, now)
	if err != nil {
		return 0, err
	}
	defer func() { _ = rows.Close() }()
	var n int
	if !rows.Next() {
		return 0, errors.New("missing receipt count")
	}
	err = rows.Scan(&n)
	return n, err
}
