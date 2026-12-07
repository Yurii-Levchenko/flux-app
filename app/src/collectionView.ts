// «Усі ›» і картка вартості на Головній відкривають Collection завжди на «Усі», а не на вкладці, де людина була востаннє
// (вкладка Collection лишається змонтованою й памʼятає свій стан).
import { router } from "expo-router";

let showAll = false;

export function openCollectionAll() {
  showAll = true;
  router.push("/collection");
}

/** Collection перевіряє це при кожному фокусі: true — переключитись на «Усі». */
export function takeShowAll(): boolean {
  const v = showAll;
  showAll = false;
  return v;
}
