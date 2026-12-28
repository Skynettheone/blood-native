#include "../../Bridge.h"

uint32_t bn_open(uint8_t *, size_t) __attribute__((swift_name("liveOpen(_:_:)")));
uint32_t bn_step(uint32_t, uint32_t, const uint8_t *, size_t, uint8_t *, size_t)
    __attribute__((swift_name("liveStep(_:_:_:_:_:_:)")));
uint32_t bn_close(uint32_t, uint32_t) __attribute__((swift_name("liveClose(_:_:)")));
