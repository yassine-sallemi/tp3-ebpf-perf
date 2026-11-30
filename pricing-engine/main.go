package main

import (
	"crypto/sha256"
	"encoding/json"
	"hash/fnv"
	"log"
	"math/rand"
	"net/http"
	"os"
	"runtime"
	"strconv"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

type Config struct {
	Port          string
	CPUWork       time.Duration
	BaseLatency   time.Duration
	SlowRate      float64
	SlowLatency   time.Duration
	ErrorRate     float64
}

func envFloat(key string, def float64) float64 {
	if v, err := strconv.ParseFloat(os.Getenv(key), 64); err == nil {
		return v
	}
	return def
}

func envMs(key string, def float64) time.Duration {
	return time.Duration(envFloat(key, def) * float64(time.Millisecond))
}

func LoadConfig() Config {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	return Config{
		Port:        port,
		CPUWork:     envMs("CPU_WORK_MS", 0),
		BaseLatency: envMs("BASE_LATENCY_MS", 0),
		SlowRate:    envFloat("SLOW_RATE", 0),
		SlowLatency: envMs("SLOW_LATENCY_MS", 600),
		ErrorRate:   envFloat("ERROR_RATE", 0),
	}
}

type Decision struct {
	Delay time.Duration
	Fail  bool
}

type Faults struct {
	cfg Config
	mu  sync.Mutex
	rng *rand.Rand
}

func NewFaults(cfg Config, seed int64) *Faults {
	return &Faults{cfg: cfg, rng: rand.New(rand.NewSource(seed))}
}

func (f *Faults) Decide() Decision {
	f.mu.Lock()
	defer f.mu.Unlock()
	d := Decision{Delay: f.cfg.BaseLatency}
	if f.rng.Float64() < f.cfg.SlowRate {
		d.Delay = f.cfg.SlowLatency
	}
	d.Fail = f.rng.Float64() < f.cfg.ErrorRate
	return d
}

func threadCPU() time.Duration {
	var ts syscall.Timespec
	syscall.Syscall(syscall.SYS_CLOCK_GETTIME, 3, uintptr(unsafe.Pointer(&ts)), 0) // CLOCK_THREAD_CPUTIME_ID
	return time.Duration(ts.Nano())
}

func burnCPU(d time.Duration) {
	if d <= 0 {
		return
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	buf := make([]byte, 64)
	for start := threadCPU(); threadCPU()-start < d; {
		for i := 0; i < 200; i++ {
			s := sha256.Sum256(buf)
			copy(buf, s[:])
		}
	}
}

func unitPrice(item string) float64 {
	h := fnv.New32a()
	h.Write([]byte(item))
	return float64(500+h.Sum32()%9500) / 100
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func priceHandler(f *Faults) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		burnCPU(f.cfg.CPUWork)
		d := f.Decide()
		time.Sleep(d.Delay)
		if d.Fail {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "pricing failure"})
			return
		}
		item := r.URL.Query().Get("item")
		qty, err := strconv.Atoi(r.URL.Query().Get("qty"))
		if item == "" || err != nil || qty < 1 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "item and qty required"})
			return
		}
		up := unitPrice(item)
		writeJSON(w, http.StatusOK, map[string]any{"item": item, "qty": qty, "unitPrice": up, "total": up * float64(qty)})
	}
}

func newMux(f *Faults) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /price", priceHandler(f))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("ok")) })
	return mux
}

func main() {
	cfg := LoadConfig()
	log.Printf("pricing-engine on :%s %+v", cfg.Port, cfg)
	log.Fatal(http.ListenAndServe(":"+cfg.Port, newMux(NewFaults(cfg, time.Now().UnixNano()))))
}
