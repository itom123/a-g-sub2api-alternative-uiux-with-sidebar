package town

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/lib/pq"
)

func (s Store) loadAtlas(ctx context.Context) (*AtlasProfile, error) {
	var raw []byte
	var digest, generator string
	var version int
	err := s.read().QueryRowContext(ctx, `SELECT profile,sha256,generator,version FROM town_world_profiles WHERE id=1`).Scan(&raw, &digest, &generator, &version)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var p AtlasProfile
	if err = json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("atlas: invalid stored JSON: %w", err)
	}
	if err = p.validate(); err != nil {
		return nil, err
	}
	canonical, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(canonical)
	if p.Generator != generator || p.Version != version || hex.EncodeToString(sum[:]) != digest {
		return nil, errors.New("atlas: stored profile checksum mismatch")
	}
	return &p, nil
}

// Reads never manufacture a new world. A missing/invalid profile is not silently rerolled by a page.
func (s *Service) currentAtlas(ctx context.Context) (*AtlasProfile, error) {
	if !s.cfg.WorldEnabled {
		return nil, nil
	}
	s.atlasMu.RLock()
	p := s.atlas
	s.atlasMu.RUnlock()
	if p != nil {
		return p, nil
	}
	p, err := s.store.loadAtlas(ctx)
	if err != nil || p == nil {
		return p, err
	}
	s.atlasMu.Lock()
	if s.atlas == nil {
		s.atlas = p
	}
	p = s.atlas
	s.atlasMu.Unlock()
	return p, nil
}

// Called by the normal region worker after initial cell placement, never by an administrator's
// read-only dashboard. First-writer wins in PostgreSQL; competing gateways load that exact profile.
func (s *Service) ensureAtlas(ctx context.Context, towns []RegionTown) (*AtlasProfile, error) {
	if !s.cfg.WorldEnabled {
		return nil, nil
	}
	p, err := s.currentAtlas(ctx)
	if err != nil || p != nil {
		return p, err
	}
	mac := hmac.New(sha256.New, s.cfg.Secret)
	_, _ = mac.Write([]byte("AG:world-profile:1"))
	seed := mac.Sum(nil)
	cells := []AtlasCell{}
	for _, t := range towns {
		// Placement can precede the first saved island. Protect that already-assigned
		// cell too, or founding it later could strand the unchanged location in the sea.
		if t.X.Valid && t.Y.Valid {
			cells = append(cells, AtlasCell{int(t.X.Int64), int(t.Y.Int64)})
		}
	}
	generated, err := generateAtlas(seed, cells)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(generated)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(raw)
	_, err = s.store.DB.ExecContext(ctx, `INSERT INTO town_world_profiles(id,generator,version,profile,sha256) VALUES(1,$1,$2,$3,$4) ON CONFLICT(id) DO NOTHING`, generated.Generator, generated.Version, raw, hex.EncodeToString(sum[:]))
	if err != nil {
		return nil, err
	}
	return s.currentAtlas(ctx)
}

func atlasTownCell(t RegionTown) (AtlasCell, bool) {
	if !t.Founded || !t.X.Valid || !t.Y.Valid || t.X.Int64 < 0 || t.Y.Int64 < 0 || t.X.Int64 >= 48 || t.Y.Int64 >= 48 {
		return AtlasCell{}, false
	}
	return AtlasCell{int(t.X.Int64) + atlasOrigin, int(t.Y.Int64) + atlasOrigin}, true
}

func (p AtlasProfile) foundingAllowed() func(int, int) bool {
	river := map[AtlasCell]bool{}
	for _, path := range p.Rivers {
		for _, c := range path {
			river[c] = true
		}
	}
	return func(x, y int) bool {
		for dy := -1; dy <= 1; dy++ {
			for dx := -1; dx <= 1; dx++ {
				c := AtlasCell{x + atlasOrigin + dx, y + atlasOrigin + dy}
				if !atlasInside(c) || river[c] || math.IsInf(atlasTerrainCosts[p.Terrain[atlasIndex(c)]], 1) {
					return false
				}
			}
		}
		return true
	}
}

type atlasKnown struct {
	Deposit           string
	Knowledge         string
	At                AtlasCell
	Radius, Low, High int
}

func atlasSurveyReach(t RegionTown) float64 {
	reach := 9
	if d := t.Summary.Development; d != nil {
		reach += min(8, max(0, d.Waterworks)+max(0, d.Industry))
	}
	return float64(reach)
}

// A survey records an estimate, not inventory. Exact hidden quantities never enter these rows.
func writeAtlasKnowledge(ctx context.Context, tx *sql.Tx, user int64, known atlasKnown, at time.Time) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO town_atlas_knowledge(user_id,deposit_id,knowledge,area_x,area_y,radius,band_low,band_high,learned_at)
	 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(user_id,deposit_id) DO UPDATE
	 SET knowledge=EXCLUDED.knowledge,area_x=EXCLUDED.area_x,area_y=EXCLUDED.area_y,radius=EXCLUDED.radius,
	 band_low=EXCLUDED.band_low,band_high=EXCLUDED.band_high
	 WHERE town_atlas_knowledge.knowledge='traded' AND EXCLUDED.knowledge='surveyed'`, user, known.Deposit, known.Knowledge, known.At[0], known.At[1], known.Radius, known.Low, known.High, at)
	return err
}

func (s *Service) surveyAtlas(ctx context.Context, p *AtlasProfile, towns []RegionTown) error {
	if p == nil {
		return nil
	}
	tx, err := s.store.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, t := range towns {
		c, ok := atlasTownCell(t)
		if !ok {
			continue
		}
		reach := atlasSurveyReach(t)
		for _, d := range p.Deposits {
			if math.Hypot(float64(c[0]-d.At[0]), float64(c[1]-d.At[1])) > reach {
				continue
			}
			if err := writeAtlasKnowledge(ctx, tx, t.UserID, atlasKnown{d.ID, "surveyed", d.At, 0, d.Band, d.Band}, s.now()); err != nil {
				return err
			}
		}
	}
	if err := s.tradeAtlasKnowledge(ctx, tx, p, towns, nil); err != nil {
		return err
	}
	return tx.Commit()
}

// Unlike a public-ID hash, this jitter cannot be inverted by the recipient to recover a deposit's
// coordinate. Persist the resulting area once, so secret rotation cannot move learned geography.
func (s *Service) tradedAtlasKnowledge(user int64, d AtlasReserve) atlasKnown {
	mac := hmac.New(sha256.New, s.cfg.Secret)
	_, _ = fmt.Fprintf(mac, "AG:knowledge:%d:%s", user, d.ID)
	noise := mac.Sum(nil)
	centre := AtlasCell{min(atlasSize-1, max(0, d.At[0]+int(noise[0]%5)-2)), min(atlasSize-1, max(0, d.At[1]+int(noise[1]%5)-2))}
	// A fixed [band-1,band+1] would reveal its middle exactly. Coarse overlapping groups
	// preserve uncertainty, including the middle band, and always contain the real estimate.
	low, high := 1, 3
	if d.Band >= 4 || (d.Band == 3 && noise[2]&1 == 1) {
		low, high = 3, 5
	}
	return atlasKnown{d.ID, "traded", centre, 4, low, high}
}

func atlasExport(good string) (resource, workplace string) {
	switch good {
	case "wheat":
		return "grain", "farm"
	case "wood":
		return "timber", "lumberjack"
	case "stone":
		return "stone", "quarry"
	case "ore":
		return "iron", "mine"
	case "fish":
		return "fish", "fishery"
	default:
		return "", ""
	}
}

// Learn in the same commit as receipt of the goods, never on a GET or a browser prediction.
// Use this transaction's connection throughout: settlement already holds the global SQL lock.
func (s *Service) learnAtlasDeliveries(ctx context.Context, tx *sql.Tx, deliveries []Delivery) error {
	if !s.cfg.WorldEnabled {
		return nil
	}
	s.atlasMu.RLock()
	p := s.atlas
	s.atlasMu.RUnlock()
	reader := Store{DB: s.store.DB, txReader: tx}
	var err error
	if p == nil {
		p, err = reader.loadAtlas(ctx)
		if err != nil || p == nil {
			return err
		}
	}
	towns, err := reader.RegionTowns(ctx)
	if err != nil {
		return err
	}
	ids := make([]string, 0, len(deliveries))
	for _, d := range deliveries {
		ids = append(ids, d.ID)
	}
	return s.tradeAtlasKnowledge(ctx, tx, p, towns, ids)
}

func (s *Service) tradeAtlasKnowledge(ctx context.Context, tx *sql.Tx, p *AtlasProfile, towns []RegionTown, deliveryIDs []string) error {
	byID := map[int64]RegionTown{}
	for _, t := range towns {
		byID[t.UserID] = t
	}
	query := `SELECT DISTINCT CASE WHEN d.user_id=x.to_user THEN x.from_user ELSE x.to_user END AS exporter,
	 d.user_id,d.good FROM town_transfer_deliveries d JOIN town_transfers x ON x.id=d.transfer_id
	 WHERE x.state='confirmed' AND x.from_user IS NOT NULL AND x.to_user IS NOT NULL
	 AND d.delivered=d.amount`
	args := []any{}
	if deliveryIDs != nil {
		// Include BOTH legs when the last leg confirms a barter, while bounding the lookup
		// to this save's receipts instead of rescanning the permanent transfer history.
		query += ` AND x.id IN (SELECT transfer_id FROM town_transfer_deliveries WHERE id=ANY($1::bigint[]))`
		args = append(args, pq.Array(deliveryIDs))
	}
	rows, err := tx.QueryContext(ctx, query+` ORDER BY exporter,d.user_id,d.good`, args...)
	if err != nil {
		return err
	}
	type fact struct {
		from, to int64
		good     string
	}
	facts := []fact{}
	for rows.Next() {
		var f fact
		if err := rows.Scan(&f.from, &f.to, &f.good); err != nil {
			_ = rows.Close()
			return err
		}
		facts = append(facts, f)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return err
	}
	for _, f := range facts {
		exporter, exists := byID[f.from]
		if !exists {
			continue
		}
		if _, exists = byID[f.to]; !exists {
			continue
		}
		kind, workplace := atlasExport(f.good)
		if kind == "" || exporter.Summary.Kinds[workplace] < 1 {
			continue
		}
		at, ok := atlasTownCell(exporter)
		if !ok {
			continue
		}
		for _, d := range p.Deposits {
			if d.Kind != kind || math.Hypot(float64(at[0]-d.At[0]), float64(at[1]-d.At[1])) > atlasSurveyReach(exporter) {
				continue
			}
			if err := writeAtlasKnowledge(ctx, tx, f.to, s.tradedAtlasKnowledge(f.to, d), s.now()); err != nil {
				return err
			}
		}
	}
	return nil
}
