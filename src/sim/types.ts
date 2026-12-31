export type Dir = "N" | "E" | "S" | "W";
export type Turn = "straight" | "left" | "right";
export type Phase = "ns" | "ew" | "allred";
export type Lamp = "green" | "yellow" | "red";
export type Density = "light" | "steady" | "heavy";
export type Kind = "sedan" | "suv" | "van" | "truck";

export type CarDraw = {
  x: number;
  y: number;
  heading: number;
  length: number;
  width: number;
  color: string;
  roof: string;
  kind: Kind;
};
