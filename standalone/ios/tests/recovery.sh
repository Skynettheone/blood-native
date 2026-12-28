#!/bin/bash
exec "$(dirname "$0")/scene.sh" "${1:-booted}" Recovery recovery standalone/ios/tests/trap/Recovery.h standalone/ios/tests/trap/Recovery.swift
