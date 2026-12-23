import { useEffect, useMemo, useState } from 'react';

// The contributions file is the same for every year, so fetch and parse it once per page load.
let contributionsRequest = null;
const loadContributions = () => {
  if (!contributionsRequest) {
    contributionsRequest = fetch('/contributions.json')
      .then((response) => {
        if (!response.ok) throw new Error(`Contribution data request failed: ${response.status}`);
        return response.json();
      })
      .catch((err) => {
        contributionsRequest = null;
        throw err;
      });
  }
  return contributionsRequest;
};

export const useGitHubContributions = (year, username = 'Corelocked') => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [availableYears, setAvailableYears] = useState([]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);

      try {
        const json = await loadContributions();
        const years = Object.keys(json || {})
          .filter((key) => json[key]?.[username])
          .map(Number)
          .filter(Number.isInteger)
          .sort((a, b) => b - a);
        if (!cancelled) setAvailableYears((prev) => (prev.length === years.length && prev.every((y, i) => y === years[i]) ? prev : years));
        const entry = json?.[String(year)]?.[username];
        if (!entry) throw new Error(`No contribution data for ${username} in ${year}`);

        if (!cancelled) setData(entry);
      } catch (err) {
        if (!cancelled) {
          setData(null);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [year, username]);

  return useMemo(() => ({ data, loading, error, availableYears }), [data, loading, error, availableYears]);
};
