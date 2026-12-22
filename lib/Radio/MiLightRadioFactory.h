#include <RF24.h>
#include <PL1167_nRF24.h>
#include <MiLightRadioConfig.h>
#include <MiLightRadio.h>
#include <NRF24MiLightRadio.h>
#include <LT8900MiLightRadio.h>
#include <RF24PowerLevel.h>
#include <RF24Channel.h>
#include <Settings.h>
#include <ArduinoJson.h>
#include <vector>
#include <memory>

#ifndef _MILIGHT_RADIO_FACTORY_H
#define _MILIGHT_RADIO_FACTORY_H

class MiLightRadioFactory {
public:

  virtual ~MiLightRadioFactory() { };
  virtual std::shared_ptr<MiLightRadio> create(const MiLightRadioConfig& config) = 0;
  virtual void fillDiagnostics(JsonObject& obj) { }

  // Samples each 1 MHz channel `passes` times and stores the number of samples in which a carrier
  // was detected.  Returns false if the radio doesn't support this or isn't responding.
  virtual bool scanChannels(uint8_t* hits, uint8_t count, uint8_t passes) { return false; }

  static std::shared_ptr<MiLightRadioFactory> fromSettings(const Settings& settings);

};

class NRF24Factory : public MiLightRadioFactory {
public:

  NRF24Factory(
    uint8_t cePin,
    uint8_t csnPin,
    RF24PowerLevel rF24PowerLevel,
    const std::vector<RF24Channel>& channels,
    RF24Channel listenChannel
  );

  virtual std::shared_ptr<MiLightRadio> create(const MiLightRadioConfig& config);
  virtual void fillDiagnostics(JsonObject& obj);
  virtual bool scanChannels(uint8_t* hits, uint8_t count, uint8_t passes);

protected:

  RF24 rf24;
  const std::vector<RF24Channel>& channels;
  const RF24Channel listenChannel;

};

class LT8900Factory : public MiLightRadioFactory {
public:

  LT8900Factory(uint8_t csPin, uint8_t resetPin, uint8_t pktFlag);

  virtual std::shared_ptr<MiLightRadio> create(const MiLightRadioConfig& config);

protected:

  uint8_t _csPin;
  uint8_t _resetPin;
  uint8_t _pktFlag;

};

#endif
