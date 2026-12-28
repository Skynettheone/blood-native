#!/bin/bash
exec "$(dirname "$0")/scene.sh" "${1:-booted}" Playback playback standalone/ios/Bridge.h standalone/ios/tests/Playback.swift
