const API_BASE_URL = process.env.REACT_APP_UPI_API_BASE_URL || "http://localhost:5001";

export const registrationAccessKey = (paymentGroupId) => `upi-access-${paymentGroupId}`;

export const saveRegistrationAccess = (paymentGroupId, accessToken) => {
  sessionStorage.setItem(registrationAccessKey(paymentGroupId), accessToken);
};

export const getRegistrationAccess = (paymentGroupId) =>
  sessionStorage.getItem(registrationAccessKey(paymentGroupId));

export const upiApiRequest = async (path, { accessToken, ...options } = {}) => {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = {
    ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...options.headers,
  };
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (requestError) {
    if (requestError instanceof TypeError) {
      throw new Error(
        `Could not reach the API at ${API_BASE_URL}. Check that it is running and allows this page's origin in CORS.`
      );
    }
    throw requestError;
  }
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || `UPI service request failed (${response.status}).`);
  }
  return result;
};

export const upiApiBaseUrl = API_BASE_URL;
