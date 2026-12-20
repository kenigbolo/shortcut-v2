export type PortInput = {
  name: string;
  lat: number;
  lon: number;
};

export type CargoInput = {
  id: string;
  weight: number;
  volume: number | null;
  presentPort: PortInput;
  destinationPort: PortInput;
  arrivalDate: string;
};

export type ShipInput = {
  id: string;
  availableSpace: number;
  deadWeight: number;
  presentPort: PortInput;
  destinationPort: PortInput | null;
  departureDate: string;
};

export type ScoreResult = {
  cargoId: string;
  shipId: string;
  utilizationPct: number;
  ballastNm: number;
  co2KgPerTonneMile: number;
  suggestedSpeedKnots: number;
  confidence: number;
  explanation: string;
};

export type CargoBatchRequest = {
  kind: 'cargo';
  listing: CargoInput;
  candidates: ShipInput[];
};

export type ShipBatchRequest = {
  kind: 'ship';
  listing: ShipInput;
  candidates: CargoInput[];
};

export type ScoreBatchRequest = CargoBatchRequest | ShipBatchRequest;

export type ScoreBatchResponse = {
  results: ScoreResult[];
};

export type ScoreView = {
  utilizationPct: number | null;
  ballastNm: number | null;
  co2KgPerTonneMile: number | null;
  suggestedSpeedKnots: number | null;
  confidence: number | null;
  explanation: string | null;
  computedAt: Date | null;
};
