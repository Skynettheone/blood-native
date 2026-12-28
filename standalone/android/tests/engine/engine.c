#include <jni.h>
#include <stdint.h>
#include <string.h>

#define ENGINE(method) Java_dev_bloodnative_tour_Engine_##method
#define TEST(method) Java_dev_bloodnative_tour_EngineTests_##method

static int fail, steps, retries, closes;

JNIEXPORT void JNICALL TEST(reset)(JNIEnv *env, jclass cls, jint failure) {
    fail = failure;
    steps = retries = closes = 0;
}

JNIEXPORT jint JNICALL TEST(stepCount)(JNIEnv *env, jclass cls) { return steps; }
JNIEXPORT jint JNICALL TEST(restCount)(JNIEnv *env, jclass cls) { return retries; }
JNIEXPORT jint JNICALL TEST(closeCount)(JNIEnv *env, jclass cls) { return closes; }

JNIEXPORT jstring JNICALL ENGINE(trap)(JNIEnv *env, jobject self) {
    return (*env)->NewStringUTF(env, "simulated trap");
}

JNIEXPORT jlong JNICALL ENGINE(open)(JNIEnv *env, jobject self, jobject out) {
    if (fail == 1) return 0;
    uint64_t handle = 1;
    memcpy((*env)->GetDirectBufferAddress(env, out), &handle, sizeof handle);
    return 1;
}

JNIEXPORT jlong JNICALL ENGINE(step)(JNIEnv *env, jobject self, jlong lo, jlong hi, jobject in, jint size, jobject out) {
    if (++steps > 1) {
        if (fail == 2 || fail == 22) return 0;
        if (fail == 3 || fail == 14 || fail == 15) return 262145;
        if (fail == 12) return UINT32_MAX - 2;
        if (fail == 13) return 6;
        if (fail == 19) return 64 * 1024 * 1024 + 5;
        static const struct { int length; uint32_t words[5]; } malformed[] = {
            [5] = {1, {6}},
            [6] = {3, {14, 8, 16}},
            [7] = {3, {1, 2, UINT32_MAX}},
            [8] = {3, {4, 1, UINT32_MAX}},
            [9] = {3, {3, 1, UINT32_MAX}},
            [10] = {5, {3, 1, 1, (13 << 16) | 1, UINT32_MAX}},
            [11] = {4, {3, 1, 1, 99}},
            [16] = {1, {255}},
            [17] = {2, {6, 99}},
            [18] = {4, {3, 1, 1, (99 << 16) | 1}},
            [20] = {4, {3, 1, 1, (1 << 16) | 1}},
            [21] = {3, {4, 1, 2147483647}},
            [23] = {1, {6}}
        };
        int bytes = malformed[fail].length * 4;
        memcpy((*env)->GetDirectBufferAddress(env, out), malformed[fail].words, bytes);
        return bytes | 1;
    }
    uint32_t ops[] = {
        1, 1, 4, 0x77656956,
        2, 1, 1, 0, 0,
        6, 1,
        14, 7, 0, 0, 2, 0x5d5b,
        17, 1
    };
    memcpy((*env)->GetDirectBufferAddress(env, out), ops, sizeof ops);
    return sizeof ops | 1;
}

JNIEXPORT jlong JNICALL ENGINE(rest)(JNIEnv *env, jobject self, jlong lo, jlong hi, jobject out) {
    retries++;
    if (fail == 14) return 1;
    if (fail != 15) return 0;
    uint32_t *words = (*env)->GetDirectBufferAddress(env, out);
    for (int i = 0; i < 65536; i += 2) {
        words[i] = 17;
        words[i + 1] = 0;
    }
    return 262145;
}

JNIEXPORT jlong JNICALL ENGINE(close)(JNIEnv *env, jobject self, jlong lo, jlong hi) {
    closes++;
    return fail == 4 || fail == 22 || fail == 23 ? 0 : 1;
}
