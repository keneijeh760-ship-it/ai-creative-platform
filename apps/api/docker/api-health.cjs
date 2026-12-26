// Healthy when the API answers and can reach its database.
fetch(`http://127.0.0.1:${process.env.API_PORT ?? 4000}/health`, { signal: AbortSignal.timeout(4000) })
  .then((response) => process.exit(response.ok ? 0 : 1))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
