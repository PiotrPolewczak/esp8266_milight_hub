# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

ESP8266/ESP32 firmware that acts as a replacement WiFi gateway for Milight/LimitlessLED smart bulbs. It communicates with bulbs over 2.4 GHz RF (via NRF24L01+ or LT8900 radio modules) and exposes REST API, MQTT, UDP, and a Web UI.

## Build System

This project uses [PlatformIO](https://platformio.org/) for firmware and npm for the Web UI.

### Firmware

```bash
# Build one environment (`pio run` alone builds all of them, slowly)
pio run -e d1_mini

# Build and upload to specific board
platformio run -e d1_mini --target upload
platformio run -e nodemcuv2 --target upload
platformio run -e esp32 --target upload

# OTA upload via curl to /firmware; set upload_port in platformio.ini [env:ota] to the hub's IP first
platformio run -e ota --target upload

# Serial monitor (9600 baud)
pio device monitor
```

Supported environments: `nodemcuv2`, `d1_mini`, `esp12`, `esp07`, `huzzah`, `d1_mini_pro`, `esp32`

The pre-build script `.build_web.py` automatically runs `npm install && npm run build` in `web2/` before compiling firmware. If npm is missing or the web build fails, it only prints a warning and the firmware is built with the stale headers already in `dist/`.

`.get_version.py` derives the firmware version from `git describe`. `platformio.ini` invokes it as `!py` (Windows launcher) in this working copy; upstream uses `!python3`, which CI (Linux) needs, so don't include that change in upstream commits.

CI (`.github/workflows/build.yaml`) runs `pio run` and `swagger-cli validate ./docs/openapi.yaml`.

### Web UI (`web2/`)

```bash
cd web2
npm install

# Production build; also regenerates the headers in ../dist that the firmware includes
npm run build

# Development build with file watching (does not touch ../dist)
npm run watch

# Dev server: open http://localhost:3000/index.html; everything else is proxied to a real hub.
# Set both variables, as each has its own hardcoded default IP.
npx cross-env PROXY_URL=http://<hub-hostname> WS_PROXY_URL=ws://<hub-hostname>:81 node server.js

# Type check (esbuild does not check types)
npx tsc --noEmit
```

There are no web tests or lint scripts. `web/` is the legacy UI and is not built.

### Running Tests

```bash
# On-board unit tests: flashes and runs on a connected board
pio test -e d1_mini

# Compile the unit tests without a board
pio test -e d1_mini --without-uploading --without-testing

# Integration tests (require a running hub, plus an MQTT broker for the MQTT specs)
# First copy settings.json.example -> settings.json and espmh.env.example -> espmh.env, then edit both
cd test/remote
bundle install
bundle exec rspec
bundle exec rspec spec/state_spec.rb        # one file
bundle exec rspec spec/state_spec.rb:42     # one example, by line
bundle exec rspec -e "toggle command"       # by description
```

Unit tests are all in `test/d1_mini/test.cpp`; to run a single one, comment out the other `RUN_TEST` lines in its `setup()`. The integration tests change the target hub's settings and state, so don't point them at a hub in use.

## Architecture

### Entry Point

`src/main.cpp` wires all components together in `setup()` and `loop()`. Key globals: `MiLightClient`, `RadioSwitchboard`, `PacketSender`, `MiLightHttpServer`, `MqttClient`, `GroupStateStore`, `TransitionController`.

`applySettings()` runs at boot and after every settings save. It deletes and recreates the client, radios, packet sender, state store and MQTT client. Long-lived objects such as `MiLightHttpServer` and the UDP servers therefore hold references to the global pointers (`MiLightClient*&`); never cache the raw pointers.

### Core Subsystems (`lib/`)

**`MiLight/`** — RF protocol layer
- `PacketFormatter` (base class) → subclasses per remote type: `RgbCctPacketFormatter`, `CctPacketFormatter`, `RgbPacketFormatter`, `RgbwPacketFormatter`, `FUT089PacketFormatter`, `FUT091PacketFormatter`, `FUT020PacketFormatter`, etc.
- `MiLightClient` — high-level interface to send commands; takes a `BulbId` (device type + device ID + group ID) and a JSON command object
- `MiLightRemoteConfig` — maps remote types to their packet formatters and radio configs
- `RadioSwitchboard` — manages multiple radio instances, cycles through them for listening
- `PacketSender` / `PacketQueue` — queues RF packets and handles repeat transmissions

**`MiLightState/`** — State persistence
- `GroupState` — tracks all light properties (brightness, color, kelvin, status, etc.) for one bulb group
- `GroupStateStore` — LRU cache of `GroupState` objects backed by filesystem persistence (`GroupStatePersistence`)

**`Radio/`** — Hardware radio drivers
- `NRF24MiLightRadio` / `LT8900MiLightRadio` implement the `MiLightRadio` interface
- `PL1167_nRF24` — low-level NRF24 driver implementing the PL1167 protocol used by Milight
- `MiLightRadioFactory` — creates the appropriate radio based on Settings

**`WebServer/`** — `MiLightHttpServer` handles all REST API routes using `RichHttpServer` (PathVariableHandlers)

**`MQTT/`**
- `MqttClient` — subscribes to command topics, publishes state updates
- `BulbStateUpdater` — batches and throttles MQTT state publishes
- `HomeAssistantDiscoveryClient` — publishes HA auto-discovery messages

**`Udp/`** — UDP gateway emulation (v5 and v6 protocols)

**`Transitions/`** — `TransitionController` manages smooth transitions between states; `FieldTransition` and `ColorTransition` implement linear interpolation, fired on a configurable period

**`Settings/`** — `Settings` class serializes/deserializes all config to/from the filesystem (`/config.json`) as JSON; aliases are stored separately in `/aliases.bin`

**`Types/`** — Shared types: `BulbId`, `GroupStateField`, `MiLightRemoteType`, `ParsedColor`, etc.

### Web UI Architecture (`web2/`)

React + TypeScript + Tailwind + shadcn/ui, built with esbuild. The build outputs:
- Compiled JS/CSS into `web2/dist/versions/<version>/`
- C++ headers with the gzipped HTML/JS/CSS as byte arrays into `dist/` (included by `MiLightHttpServer.cpp`)

Both outputs are generated but checked in; don't edit them by hand.

**CDN loading**: in production builds, `web2/src/pageload.js` first tries to load the JS/CSS from jsDelivr (the `web2` branch of upstream `sidoh/esp8266_milight_hub`, at the version in `web2/package.json`), then falls back to the hub's embedded copy. As of December 2026 that branch no longer exists and the CDN returns 404, so the embedded copy is what loads. If `cdnBase` is pointed at a working ref such as `master`, upstream's bundle would silently replace local UI changes under the same version number.

The API client in `web2/api/api-zod.ts` is generated from `docs/openapi.yaml` using `openapi-zod-client`.

When changing an API route, update the handler in `MiLightHttpServer`, `docs/openapi.yaml`, and the client. Never edit `api-zod.ts` by hand: regenerating it from the spec reproduces the file exactly, so manual entries would be lost.

To regenerate the API client (from `web2/`):
```bash
openapi-zod-client ../docs/openapi.yaml -o ./api/api-zod.ts --with-description --export-schemas
```

### Key Design Patterns

- **Device identity**: A bulb group is identified by `(MiLightRemoteType, deviceId uint16, groupId uint8)` — the `BulbId` struct.
- **Packet flow**: Command → `MiLightClient::update()` → `PacketFormatter::buildPackets()` → `PacketSender` queue (drained in `loop()`) → `RadioSwitchboard` → RF transmission → `onPacketSentHandler()` callback → state update + MQTT publish + WebSocket (port 81) broadcast. State changes only after the last repeat is sent, by parsing the packet back, so a formatter's `parsePacket()` must mirror its encoding.
- **Listening**: when nothing is queued, `handleListen()` polls one radio config per loop and passes sniffed packets to the same `onPacketSentHandler()`, so physical remotes update hub state too.
- **Command field order**: `MiLightClient::FIELD_ORDERINGS` fixes the order in which JSON fields are applied; brightness/level must follow mode and color because they are specific to the bulb mode.
- **Adding a remote type**: `MiLightRemoteConfig::ALL_REMOTES` is indexed by the `MiLightRemoteType` enum value, so both must stay in the same order.
- **Platform abstraction**: `lib/Environment/ProjectFS.h` and `ProjectWifi.h` wrap the filesystem and WiFi setup. `ProjectFS` is SPIFFS unless `MILIGHT_USE_LITTLE_FS` is defined (it isn't by default). An untracked `lib/Environment/wifi_credentials.h` defining `ESPMH_WIFI_SSID` and `ESPMH_WIFI_PASSWORD` connects WiFi at boot without the captive portal. The `#ifdef ESP8266 / #elif ESP32` pattern is used throughout.
- **Debug flags** (in `platformio.ini`): `DEBUG_PRINTF`, `MQTT_DEBUG`, `MILIGHT_UDP_DEBUG`, `STATE_DEBUG` — uncomment to enable verbose serial output.

### Radio Protocol Notes

Milight uses a custom protocol over NRF24L01 in non-standard mode (via PL1167 framing). The V2 packet format (`V2PacketFormatter`, `V2RFEncoding`) is used by newer remote types. Each remote type has a fixed set of RF channels it operates on (defined in `MiLightRadioConfig`).
