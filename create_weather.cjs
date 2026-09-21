const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

if (!code.includes('setWeather')) {
  // Add state
  code = code.replace(
    'const [muted, setMutedLocal] = useState<boolean>(() => isChimeMuted());',
    `const [muted, setMutedLocal] = useState<boolean>(() => isChimeMuted());
    const [weather, setWeather] = useState<{ temp: number; code: number } | null>(null);

    useEffect(() => {
      const fetchWeather = async () => {
        try {
          const geoRes = await fetch('https://get.geojs.io/v1/ip/geo.json');
          if (!geoRes.ok) return;
          const geoData = await geoRes.json();
          const weatherRes = await fetch(\`https://api.open-meteo.com/v1/forecast?latitude=\${geoData.latitude}&longitude=\${geoData.longitude}&current_weather=true\`);
          if (!weatherRes.ok) return;
          const weatherData = await weatherRes.json();
          setWeather({
            temp: Math.round(weatherData.current_weather.temperature),
            code: weatherData.current_weather.weathercode
          });
        } catch (err) {
          console.error("Hava durumu alınamadı", err);
        }
      };
      fetchWeather();
    }, []);

    const getWeatherIcon = (code: number) => {
      if (code === 0) return '☀️';
      if (code === 1 || code === 2) return '⛅';
      if (code === 3) return '☁️';
      if (code >= 45 && code <= 48) return '🌫️';
      if (code >= 51 && code <= 67) return '🌧️';
      if (code >= 71 && code <= 77) return '❄️';
      if (code >= 80 && code <= 82) return '🌧️';
      if (code >= 85 && code <= 86) return '❄️';
      if (code >= 95 && code <= 99) return '⛈️';
      return '🌡️';
    };`
  );

  const buttonRegex = /<button[\s\S]*?onClick=\{toggleMute\}[\s\S]*?<\/button>/;
  
  const replacement = `<div className="flex flex-col items-end gap-2 shrink-0">
              <button
                onClick={toggleMute}
                title={muted ? 'Bildirim sesini aç' : 'Bildirim sesini kapat'}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[14px] leading-none text-slate-600 hover:bg-slate-100 transition-colors"
              >
                {muted ? '🔕' : '🔔'}
              </button>
              {weather && (
                <div className="flex items-center gap-1.5 rounded-lg border border-sky-100 bg-sky-50/80 px-2 py-1 text-sky-700" title="Şu anki hava durumu">
                  <span className="text-[14px] leading-none">{getWeatherIcon(weather.code)}</span>
                  <span className="text-[11px] font-bold">{weather.temp}°C</span>
                </div>
              )}
            </div>`;

  code = code.replace(buttonRegex, replacement);

  fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
}
