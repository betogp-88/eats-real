-- Envíos: paquetería y número de guía en pedidos; se marcan como enviados en Shopify.
-- Ejecutar COMPLETO después de 0010. Aplica a public (Eats Real) y a maix.

-- ===== Envíos: paquetería y guía del pedido (se envían a Shopify al despachar) — bloque por esquema =====
set search_path to public, public;
alter table pedidos add column if not exists paqueteria text;
alter table pedidos add column if not exists guia text;
alter table pedidos add column if not exists guia_url text;
alter table pedidos add column if not exists enviado_shopify_en timestamptz;
reset search_path;

-- ===== Envíos: paquetería y guía del pedido (se envían a Shopify al despachar) — bloque por esquema =====
set search_path to maix, public;
alter table pedidos add column if not exists paqueteria text;
alter table pedidos add column if not exists guia text;
alter table pedidos add column if not exists guia_url text;
alter table pedidos add column if not exists enviado_shopify_en timestamptz;
reset search_path;
