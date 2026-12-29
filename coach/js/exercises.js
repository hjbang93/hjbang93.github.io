// Built-in exercises are stored under one key so logs and reviews match in either language.
export const EXERCISES = { Squat: '스쿼트', Deadlift: '데드리프트', Lunge: '런지', 'Hip thrust': '힙 쓰러스트', 'Bench press': '벤치프레스', 'Overhead press': '오버헤드 프레스', Row: '로우', 'Push-up': '푸시업', 'Pull-up': '풀업' };
export function exerciseKey(name) {
  const n = name.trim(), low = n.toLowerCase();
  for (const [en, ko] of Object.entries(EXERCISES)) if (low === en.toLowerCase() || n.replace(/\s/g, '') === ko.replace(/\s/g, '')) return en;
  return n;
}
