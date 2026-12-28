#include <jni.h>
#include <stdint.h>
#include <string.h>

#define ENGINE(method) Java_dev_bloodnative_tour_Engine_##method
#define TEST(method) Java_dev_bloodnative_tour_EngineTests_##method

static int fail, steps, closes;

JNIEXPORT void JNICALL TEST(reset)(JNIEnv *env, jclass cls, jint failure) {
    fail = failure;
    steps = closes = 0;
}

JNIEXPORT jint JNICALL TEST(stepCount)(JNIEnv *env, jclass cls) { return steps; }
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
    if (++steps > 1) return fail == 2 ? 0 : 262145;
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
    return 0;
}

JNIEXPORT jlong JNICALL ENGINE(close)(JNIEnv *env, jobject self, jlong lo, jlong hi) {
    closes++;
    return fail == 4 ? 0 : 1;
}
