/** Connectors: free public data services that need no account or key. Hosts are fixed; user text only fills in parameters. */

export type ConnectorAnswer = { text: string; title: string; url: string };

const HEADERS = { accept: "application/json", "user-agent": "AvalonConnectors/1.0" };

async function getJson(url: string, notFound: string): Promise<any> {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8_000) });
  if (response.status === 404) throw new Error(notFound);
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned ${response.status}. Try again later.`);
  return response.json();
}

const US_STATES = "AL:Alabama,AK:Alaska,AZ:Arizona,AR:Arkansas,CA:California,CO:Colorado,CT:Connecticut,DE:Delaware,FL:Florida,GA:Georgia,HI:Hawaii,ID:Idaho,IL:Illinois,IN:Indiana,IA:Iowa,KS:Kansas,KY:Kentucky,LA:Louisiana,ME:Maine,MD:Maryland,MA:Massachusetts,MI:Michigan,MN:Minnesota,MS:Mississippi,MO:Missouri,MT:Montana,NE:Nebraska,NV:Nevada,NH:New Hampshire,NJ:New Jersey,NM:New Mexico,NY:New York,NC:North Carolina,ND:North Dakota,OH:Ohio,OK:Oklahoma,OR:Oregon,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,SD:South Dakota,TN:Tennessee,TX:Texas,UT:Utah,VT:Vermont,VA:Virginia,WA:Washington,WV:West Virginia,WI:Wisconsin,WY:Wyoming";
const STATE_NAMES = new Map(US_STATES.split(",").map(pair => pair.split(":") as [string, string]));

const SKY: [number, string][] = [[0, "clear"], [3, "partly cloudy or overcast"], [48, "foggy"], [57, "drizzle"], [67, "rain"], [77, "snow"], [82, "rain showers"], [86, "snow showers"], [99, "thunderstorms"]];

const temperature = (celsius: number) => `${Math.round((celsius * 9) / 5 + 32)}°F (${Math.round(celsius)}°C)`;

export async function weather(place: string): Promise<ConnectorAnswer> {
  const [name, region = ""] = place.split(",").map(part => part.trim());
  const notFound = `I couldn't find a place called "${place}".`;
  const found = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: "10", language: "en" })}`, notFound);
  const wanted = (STATE_NAMES.get(region.toUpperCase()) ?? region).toLowerCase();
  const results: any[] = found.results ?? [];
  const spot = wanted
    ? results.find(r => [r.admin1, r.country, r.country_code].some(v => String(v ?? "").toLowerCase() === wanted))
    : results[0];
  if (!spot) throw new Error(notFound);
  const forecast = await getJson(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
    latitude: String(spot.latitude), longitude: String(spot.longitude), timezone: "auto", forecast_days: "1",
    current: "temperature_2m,weather_code", daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  })}`, notFound);
  const { current, daily } = forecast;
  const sky = SKY.find(([limit]) => current.weather_code <= limit)?.[1] ?? "unknown conditions";
  const label = [spot.name, spot.admin1, spot.country].filter(Boolean).join(", ");
  const rain = daily.precipitation_probability_max?.[0];
  return {
    text: `${label}: ${temperature(current.temperature_2m)} and ${sky} right now. Today's high is ${temperature(daily.temperature_2m_max[0])}, low ${temperature(daily.temperature_2m_min[0])}${typeof rain === "number" ? `, with a ${rain}% chance of rain or snow` : ""}.`,
    title: "Open-Meteo weather",
    url: "https://open-meteo.com/",
  };
}

export async function define(word: string): Promise<ConnectorAnswer> {
  if (!/^[a-z][a-z'-]{0,39}$/i.test(word)) throw new Error("I can only define a single English word.");
  const entries = await getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`, `The dictionary has no entry for "${word}".`);
  const meanings: any[] = entries[0]?.meanings ?? [];
  const lines = meanings.slice(0, 3).map(m => `- *${m.partOfSpeech}*: ${m.definitions?.[0]?.definition ?? ""}`);
  if (!lines.length) throw new Error(`The dictionary has no entry for "${word}".`);
  return { text: `**${word.toLowerCase()}**\n${lines.join("\n")}`, title: `${word} - Free Dictionary`, url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word.toLowerCase())}` };
}

export async function githubRepo(repo: string): Promise<ConnectorAnswer> {
  if (!/^[\w-]{1,39}\/(?!\.{1,2}$)[\w.-]{1,100}$/.test(repo)) throw new Error("Give the repository as owner/name.");
  const data = await getJson(`https://api.github.com/repos/${repo}`, `There is no public GitHub repository called ${repo}.`);
  const facts = [data.language, `${data.stargazers_count} stars`, `${data.open_issues_count} open issues and pull requests`, data.license?.spdx_id, `last push ${String(data.pushed_at).slice(0, 10)}`].filter(Boolean);
  return { text: `**${data.full_name}**: ${data.description ?? "No description."}\n${facts.join(" · ")}`, title: data.full_name, url: data.html_url };
}
