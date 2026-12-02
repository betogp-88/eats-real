-- ===== Envíos: paquetería y guía del pedido (se envían a Shopify al despachar) — bloque por esquema =====
set search_path to __SCHEMA__, public;
alter table pedidos add column if not exists paqueteria text;
alter table pedidos add column if not exists guia text;
alter table pedidos add column if not exists guia_url text;
alter table pedidos add column if not exists enviado_shopify_en timestamptz;
reset search_path;
