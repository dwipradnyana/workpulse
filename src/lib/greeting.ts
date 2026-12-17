export type Greeting = "Good morning" | "Good afternoon" | "Good evening";

export function getGreeting(date: Date): Greeting {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}
