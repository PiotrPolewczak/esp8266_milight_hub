#include <MiLightRadioFactory.h>

std::shared_ptr<MiLightRadioFactory> MiLightRadioFactory::fromSettings(const Settings& settings) {
  switch (settings.radioInterfaceType) {
    case nRF24:
      return std::make_shared<NRF24Factory>(
        settings.csnPin,
        settings.cePin,
        settings.rf24PowerLevel,
        settings.rf24Channels,
        settings.rf24ListenChannel
      );

    case LT8900:
      return std::make_shared<LT8900Factory>(settings.csnPin, settings.resetPin, settings.cePin);

    default:
      return NULL;
  }
}

NRF24Factory::NRF24Factory(
  uint8_t csnPin,
  uint8_t cePin,
  RF24PowerLevel rF24PowerLevel,
  const std::vector<RF24Channel>& channels,
  RF24Channel listenChannel
)
: rf24(RF24(cePin, csnPin)),
  channels(channels),
  listenChannel(listenChannel)
{
  rf24.setPALevel(RF24PowerLevelHelpers::rf24ValueFromValue(rF24PowerLevel));
}

std::shared_ptr<MiLightRadio> NRF24Factory::create(const MiLightRadioConfig &config) {
  return std::make_shared<NRF24MiLightRadio>(rf24, config, channels, listenChannel);
}

void NRF24Factory::fillDiagnostics(JsonObject& obj) {
  obj[F("chip_connected")] = rf24.isChipConnected();

  uint8_t paLevel = rf24.getPALevel();
  const char* paNames[] = {"MIN", "LOW", "HIGH", "MAX"};
  obj[F("pa_level")] = paLevel < 4 ? paNames[paLevel] : "UNKNOWN";
}

bool NRF24Factory::scanChannels(uint8_t* hits, uint8_t count, uint8_t passes) {
  if (! rf24.isChipConnected()) {
    return false;
  }

  memset(hits, 0, count);
  rf24.stopListening();

  // WiFi and other 2.4 GHz traffic is bursty, so a single sample per channel misses most of it.
  // Sweep the whole band repeatedly so that samples of one channel are spread out over time.
  for (uint8_t pass = 0; pass < passes; pass++) {
    for (uint8_t ch = 0; ch < count; ch++) {
      rf24.setChannel(ch);
      rf24.startListening();
      // RPD is valid after 130us of RX settling + 40us of AGC delay
      delayMicroseconds(200);
      if (rf24.testRPD()) {
        hits[ch]++;
      }
      rf24.stopListening();
    }
    // Keep the watchdog and WiFi stack happy
    yield();
  }

  return true;
}

LT8900Factory::LT8900Factory(uint8_t csPin, uint8_t resetPin, uint8_t pktFlag)
  : _csPin(csPin),
    _resetPin(resetPin),
    _pktFlag(pktFlag)
{ }

std::shared_ptr<MiLightRadio> LT8900Factory::create(const MiLightRadioConfig& config) {
  return std::make_shared<LT8900MiLightRadio>(_csPin, _resetPin, _pktFlag, config);
}
