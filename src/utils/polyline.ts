const encodeValue = (value: number) => {
  // Zigzag-encode, then chunk into 5-bit groups, least significant first.
  let zigzag = value < 0 ? ~(value << 1) : value << 1;
  let encoded = '';
  while (zigzag >= 0x20) {
    encoded += String.fromCharCode((0x20 | (zigzag & 0x1f)) + 63);
    zigzag >>= 5;
  }
  return encoded + String.fromCharCode(zigzag + 63);
};

export const encode = (
  coordinates: number[][],
  precision: number = 6
): string => {
  const factor = Math.pow(10, precision);
  let previousLat = 0;
  let previousLng = 0;
  let encoded = '';

  for (const [lat, lng] of coordinates) {
    // Deltas are encoded on the rounded integers, not on the float deltas.
    const latValue = Math.round(lat! * factor);
    const lngValue = Math.round(lng! * factor);
    encoded += encodeValue(latValue - previousLat);
    encoded += encodeValue(lngValue - previousLng);
    previousLat = latValue;
    previousLng = lngValue;
  }

  return encoded;
};

export const decode = (str: string, precision: number = 6) => {
  // Handle invalid inputs
  if (!str || typeof str !== 'string') {
    return [];
  }

  let index = 0;
  let lat = 0;
  let lng = 0;
  const coordinates = [];
  let shift = 0;
  let result = 0;
  let byte = null;
  let latitude_change;
  let longitude_change;

  const factor = Math.pow(10, precision);

  // Coordinates have variable length when encoded, so just keep
  // track of whether we've hit the end of the string. In each
  // loop iteration, a single coordinate is decoded.
  while (index < str.length) {
    // Reset shift, result, and byte
    byte = null;
    shift = 0;
    result = 0;

    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    latitude_change = result & 1 ? ~(result >> 1) : result >> 1;

    shift = result = 0;

    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    longitude_change = result & 1 ? ~(result >> 1) : result >> 1;

    lat += latitude_change;
    lng += longitude_change;

    coordinates.push([lat / factor, lng / factor]);
  }

  return coordinates;
};
