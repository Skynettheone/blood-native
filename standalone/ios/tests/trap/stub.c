#include "blood_app.h"
#include <assert.h>
#include <string.h>

int mode, steps, closes;

const char *blood_last_trap_msg(void) { return "test trap"; }

uint32_t bn_open(uint8_t *out, size_t length) {
    if (mode == 1) return 0;
    assert(length >= 8);
    out[0] = 42;
    return 1;
}

uint32_t bn_step(uint32_t lo, uint32_t hi, const uint8_t *input, size_t input_length, uint8_t *out, size_t length) {
    assert(lo == 42 && hi == 0);
    steps++;
    if (steps == 1) {
        const uint32_t draw[] = {
            1, 1, 4, 0x77656956,
            2, 12, 1, 0, 0,
            6, 12,
            12, 10, 2, 0,
            14, 7, 0, 0, 2, 0x5d5b
        };
        assert(length >= sizeof(draw));
        memcpy(out, draw, sizeof(draw));
        return sizeof(draw) | 1;
    }
    if (mode == 2) return 0;
    return (uint32_t)length + 5;
}

uint32_t bn_rest(uint32_t lo, uint32_t hi, uint8_t *out, size_t length) {
    assert(mode == 3);
    return 0;
}

uint32_t bn_close(uint32_t lo, uint32_t hi) {
    assert(lo == 42 && hi == 0);
    closes++;
    return 1;
}
