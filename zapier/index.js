const { version } = require("./package.json");
const { version: platformVersion } = require("zapier-platform-core");
const { authentication, addApiKeyHeader } = require("./authentication");
const createShipment = require("./creates/create_shipment");
const cancelShipment = require("./creates/cancel_shipment");
const trackShipment = require("./searches/track_shipment");
const getLabel = require("./searches/get_label");
const parcelStatus = require("./triggers/parcel_status");

module.exports = {
  version,
  platformVersion,
  authentication,
  beforeRequest: [addApiKeyHeader],
  triggers: {
    [parcelStatus.key]: parcelStatus,
  },
  searches: {
    [trackShipment.key]: trackShipment,
    [getLabel.key]: getLabel,
  },
  creates: {
    [createShipment.key]: createShipment,
    [cancelShipment.key]: cancelShipment,
  },
};
