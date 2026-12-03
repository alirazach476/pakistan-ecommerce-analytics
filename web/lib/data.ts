import analytics from "@/public/data/analytics.json";
import dashboard from "@/public/data/dashboard.json";
import engineering from "@/public/data/engineering.json";
import ml from "@/public/data/ml.json";

export type Slice = typeof analytics.slices.all;

export const getDashboard = () => dashboard;
export const getAnalytics = () => analytics;
export const getEngineering = () => engineering;
export const getMl = () => ml;
