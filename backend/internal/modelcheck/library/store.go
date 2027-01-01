package library

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

type Store struct {
	Dir string
}

type copyEntry struct {
	Path string
	Info storedInfo
	Mod  time.Time
}

const maxLibraryCopies = 100

func (s Store) Open() (*Library, error) {
	entries, err := s.copies()
	if err == nil {
		for _, entry := range entries {
			bank, bankErr := readBounded(filepath.Join(entry.Path, bankPackedName), maxPackedFile)
			detector, detectorErr := readBounded(filepath.Join(entry.Path, detectorPackedName), maxPackedFile)
			info, infoErr := readBounded(filepath.Join(entry.Path, infoName), maxInfoFile)
			if bankErr != nil || detectorErr != nil || infoErr != nil {
				continue
			}
			library, loadErr := loadPacked(context.Background(), bank, detector, info, filepath.Base(entry.Path))
			if loadErr == nil {
				return library, nil
			}
		}
	} else if !os.IsNotExist(err) {
		return BuiltIn()
	}
	return BuiltIn()
}

func (s Store) Adopt(f *Files, report *Report) (*Library, error) {
	if f == nil || report == nil || !report.OK {
		return nil, errors.New("refusing a failed verification report")
	}
	if err := validateCommit(f.Commit); err != nil {
		return nil, err
	}
	bank, bankInfo, err := packBank(f.Bank)
	if err != nil {
		return nil, err
	}
	detector, err := compress(f.Detector)
	if err != nil {
		return nil, err
	}
	info := storedInfo{Info: report.Info, PackedBankSHA256: sha256Hex(bank), PackedDetectorSHA256: sha256Hex(detector)}
	info.Commit, info.BuiltAt, info.Models = f.Commit, bankInfo.BuiltAt, len(bankInfo.Models)
	info.BankSHA256, info.DetectorSHA256 = sha256Hex(f.Bank), sha256Hex(f.Detector)
	now := time.Now().UTC()
	info.AdoptedAt = &now
	infoBytes, err := json.Marshal(info)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(s.Dir, 0o755); err != nil {
		return nil, err
	}
	temporary, err := os.MkdirTemp(s.Dir, ".tmp-")
	if err != nil {
		return nil, err
	}
	keepTemporary := false
	defer func() {
		if !keepTemporary {
			_ = os.RemoveAll(temporary)
		}
	}()
	if err := writeSynced(filepath.Join(temporary, bankPackedName), bank); err != nil {
		return nil, err
	}
	if err := writeSynced(filepath.Join(temporary, detectorPackedName), detector); err != nil {
		return nil, err
	}
	if err := writeSynced(filepath.Join(temporary, infoName), infoBytes); err != nil {
		return nil, err
	}
	target := filepath.Join(s.Dir, f.Commit)
	if _, err := os.Stat(target); err == nil {
		return nil, errors.New("adopted copy already exists")
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	if err := os.Rename(temporary, target); err != nil {
		return nil, err
	}
	keepTemporary = true
	if err := syncDirectory(s.Dir); err != nil {
		return nil, err
	}
	if err := s.prune(f.Commit); err != nil {
		return nil, err
	}
	return loadPacked(context.Background(), bank, detector, infoBytes, f.Commit)
}

func (s Store) copies() ([]copyEntry, error) {
	directory, err := os.Open(s.Dir)
	if err != nil {
		return nil, err
	}
	items, readErr := directory.ReadDir(maxLibraryCopies + 1)
	closeErr := directory.Close()
	if readErr != nil && !errors.Is(readErr, io.EOF) {
		return nil, readErr
	}
	if closeErr != nil {
		return nil, closeErr
	}
	if len(items) > maxLibraryCopies {
		return nil, errors.New("too many library copies")
	}
	entries := make([]copyEntry, 0, len(items))
	for _, item := range items {
		if !item.IsDir() || strings.HasPrefix(item.Name(), ".tmp-") || validateCommit(item.Name()) != nil {
			continue
		}
		path := filepath.Join(s.Dir, item.Name())
		infoBytes, infoErr := readBounded(filepath.Join(path, infoName), maxInfoFile)
		if infoErr != nil {
			continue
		}
		info, infoErr := readStoredInfo(infoBytes)
		if infoErr != nil {
			continue
		}
		entryInfo, infoErr := item.Info()
		if infoErr != nil {
			continue
		}
		mod := entryInfo.ModTime()
		if info.AdoptedAt != nil {
			mod = *info.AdoptedAt
		}
		entries = append(entries, copyEntry{Path: path, Info: info, Mod: mod})
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Mod.After(entries[j].Mod) })
	return entries, nil
}

func (s Store) prune(current string) error {
	entries, err := s.copies()
	if err != nil {
		return err
	}
	kept := 0
	for _, entry := range entries {
		if filepath.Base(entry.Path) == current {
			continue
		}
		kept++
		if kept > 2 {
			if err := os.RemoveAll(entry.Path); err != nil {
				return err
			}
		}
	}
	return nil
}

func writeSynced(path string, data []byte) error {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	if _, err := file.Write(data); err != nil {
		_ = file.Close()
		return err
	}
	if err := file.Sync(); err != nil {
		_ = file.Close()
		return err
	}
	return file.Close()
}

func syncDirectory(path string) error {
	directory, err := os.Open(path)
	if err != nil {
		return err
	}
	err = directory.Sync()
	closeErr := directory.Close()
	if err != nil {
		if runtime.GOOS == "windows" {
			return closeErr
		}
		return err
	}
	return closeErr
}
