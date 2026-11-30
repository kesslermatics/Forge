/** Pure pseudo-random in [0, 1) per index, so sparks look scattered but render the same every time. */
export const scatter = (index: number, salt: number) => {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
