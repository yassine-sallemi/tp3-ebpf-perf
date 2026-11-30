package main

import (
	"math"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLoadConfig(t *testing.T) {
	t.Setenv("BASE_LATENCY_MS", "15")
	t.Setenv("SLOW_RATE", "0.05")
	t.Setenv("ERROR_RATE", "0.1")
	t.Setenv("CPU_WORK_MS", "1.5")
	c := LoadConfig()
	if c.BaseLatency != 15*time.Millisecond || c.SlowLatency != 600*time.Millisecond ||
		c.SlowRate != 0.05 || c.ErrorRate != 0.1 || c.CPUWork != 1500*time.Microsecond || c.Port != "8080" {
		t.Fatalf("unexpected config %+v", c)
	}
}

func TestDecideRates(t *testing.T) {
	f := NewFaults(Config{BaseLatency: 15 * time.Millisecond, SlowLatency: 600 * time.Millisecond, SlowRate: 0.05, ErrorRate: 0.1}, 42)
	const n = 100000
	slow, fail := 0, 0
	for i := 0; i < n; i++ {
		d := f.Decide()
		if d.Delay == 600*time.Millisecond {
			slow++
		}
		if d.Fail {
			fail++
		}
	}
	if math.Abs(float64(slow)/n-0.05) > 0.005 || math.Abs(float64(fail)/n-0.1) > 0.005 {
		t.Fatalf("slow=%d fail=%d", slow, fail)
	}
}

func TestBurnCPU(t *testing.T) {
	start := threadCPU()
	burnCPU(5 * time.Millisecond)
	if d := threadCPU() - start; d < 5*time.Millisecond || d > 6*time.Millisecond {
		t.Fatalf("burnCPU consumed %v, want ~5ms", d)
	}
}

func TestPriceHandler(t *testing.T) {
	ok := httptest.NewServer(newMux(NewFaults(Config{}, 1)))
	defer ok.Close()
	res, _ := http.Get(ok.URL + "/price?item=SKU-1&qty=2")
	if res.StatusCode != 200 {
		t.Fatalf("got %d", res.StatusCode)
	}
	res, _ = http.Get(ok.URL + "/price")
	if res.StatusCode != 400 {
		t.Fatalf("got %d", res.StatusCode)
	}
	ko := httptest.NewServer(newMux(NewFaults(Config{ErrorRate: 1}, 1)))
	defer ko.Close()
	res, _ = http.Get(ko.URL + "/price?item=SKU-1&qty=2")
	if res.StatusCode != 500 {
		t.Fatalf("got %d", res.StatusCode)
	}
}
