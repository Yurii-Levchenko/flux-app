// Зміна теми перемонтовує дерево екранів. Щоб людина не опинилась на головній, запам'ятовуємо, куди повернутись.
let pending: string | null = null;

export function rememberRoute(route: string): void {
  pending = route;
}

export function takePendingRoute(): string | null {
  const route = pending;
  pending = null;
  return route;
}
