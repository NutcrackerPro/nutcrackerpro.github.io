// Wrist 02.2 image offsets, lengths and SHA-256 checksums. The file is selected locally.
export const images = [
  {
    "offset": 0,
    "length": 20608,
    "sha256": "d8b7e6f71c642fdd40b090d96b4eb568f8621c58cff5bbdfa70adff5ebae6637"
  },
  {
    "offset": 32768,
    "length": 3072,
    "sha256": "6f1a779ceb2c2e8122f7c83141d3ccd8e5fbf38996bc6819d9919949169ddfad"
  },
  {
    "offset": 16777216,
    "length": 4182416,
    "sha256": "e995896acabe376038c0340ba709a3cc32e31fb4edcc7468746e1dd278cf1485"
  }
];
// Wrist 02 is recognized only as an upgrade source.
export const previous = [
  {
    "offset": 0,
    "length": 19984,
    "sha256": "846e39188a8cf76200ed4e25b3eb71097d0d4a67e5a74b041a81cfdfe5135eaf"
  },
  {
    "offset": 32768,
    "length": 3072,
    "sha256": "6f1a779ceb2c2e8122f7c83141d3ccd8e5fbf38996bc6819d9919949169ddfad"
  },
  {
    "offset": 16777216,
    "length": 4125744,
    "sha256": "0b3b0a29536e1daf46e6c5b789b0676b87e37771b364c5353d904822c8ef88c6"
  }
];
// Wrist 02.1 uses the current bootloader and table.
export const v021 = {
  "offset": 16777216,
  "length": 4125344,
  "sha256": "47d01e267e90d02fb97e51c933faa2970223a4d991afe0baffe0ca254e148e1a"
};
