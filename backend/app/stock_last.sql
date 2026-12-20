CREATE VIEW inventory_app.stock_last AS
SELECT DISTINCT ON (asset_id) * FROM inventory_app.stock_event ORDER BY asset_id, id DESC;
