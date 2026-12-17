import series1mRaw from "@/data/series_1m.json";
import gapsRaw from "@/data/gaps.json";
import incidents10sRaw from "@/data/incidents_10s.json";
import metaRaw from "@/data/meta.json";
import type {
  DatasetMeta,
  GapRecord,
  Incident10sSlice,
  MinutePoint,
} from "./types";

export const SERIES_1M: MinutePoint[] = series1mRaw as MinutePoint[];
export const GAPS: GapRecord[] = gapsRaw as GapRecord[];
export const INCIDENTS_10S: Incident10sSlice[] =
  incidents10sRaw as Incident10sSlice[];
export const DATASET_META: DatasetMeta = metaRaw as DatasetMeta;
