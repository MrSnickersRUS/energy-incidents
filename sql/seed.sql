-- Тестовые данные для РГР.
-- Пароль всех пользователей: Password123!

INSERT INTO users (full_name, email, password_hash, role) VALUES
  ('Администратор ИБ', 'admin@energy.local', '$2b$12$yAooFNxi7xmVcPVjf9WG3.j0RdvyyLPVpAloYM6Yrh.WrpEc5SdXW', 'ADMIN'),
  ('Аналитик SOC', 'analyst@energy.local', '$2b$12$yAooFNxi7xmVcPVjf9WG3.j0RdvyyLPVpAloYM6Yrh.WrpEc5SdXW', 'ANALYST'),
  ('Диспетчер подстанции', 'reporter@energy.local', '$2b$12$yAooFNxi7xmVcPVjf9WG3.j0RdvyyLPVpAloYM6Yrh.WrpEc5SdXW', 'REPORTER')
ON CONFLICT (email) DO NOTHING;

INSERT INTO energy_objects (name, object_type, location, criticality, owner_unit) VALUES
  ('ПС 220 кВ Северная', 'SUBSTATION', 'Новосибирская область', 'CRITICAL', 'Служба эксплуатации сетей'),
  ('Диспетчерский центр АСУ ТП', 'DISPATCH_CENTER', 'Новосибирск', 'CRITICAL', 'Оперативно-диспетчерская служба'),
  ('Сегмент телемеханики DMZ', 'NETWORK_SEGMENT', 'ЦОД энергопредприятия', 'HIGH', 'Служба ИТ и ИБ'),
  ('ТЭЦ-5. Сегмент инженерных станций', 'POWER_PLANT', 'Новосибирск', 'HIGH', 'Служба автоматизации')
ON CONFLICT DO NOTHING;

INSERT INTO incidents (title, description, incident_type, severity, status, energy_object_id, created_by, assigned_to, detected_at) VALUES
  ('Подозрительная авторизация в АРМ инженера', 'Зафиксирована серия неуспешных входов и успешный вход с нетипичного адреса.', 'UNAUTHORIZED_ACCESS', 'HIGH', 'IN_PROGRESS', 2, 3, 2, now() - interval '3 hours'),
  ('Аномалия Modbus-трафика', 'Система мониторинга выявила превышение частоты команд чтения регистров.', 'SCADA_ANOMALY', 'CRITICAL', 'NEW', 1, 3, 2, now() - interval '1 hour'),
  ('Сканирование DMZ телемеханики', 'IDS обнаружила последовательные SYN-пакеты к закрытым портам шлюза телемеханики.', 'NETWORK_ATTACK', 'MEDIUM', 'CONTAINED', 3, 2, 2, now() - interval '1 day')
ON CONFLICT DO NOTHING;

INSERT INTO incident_comments (incident_id, author_id, comment_text) VALUES
  (1, 2, 'Проверены журналы VPN и события доменной авторизации. Требуется временно заблокировать учетную запись.'),
  (2, 2, 'Инцидент принят в работу. Нужно сравнить трафик с нормальным профилем обмена АСУ ТП.'),
  (3, 1, 'Сегмент изолирован правилами межсетевого экрана до окончания анализа.')
ON CONFLICT DO NOTHING;

INSERT INTO audit_log (user_id, action, entity_type, entity_id, ip_address, details) VALUES
  (1, 'SEED_APPLIED', 'system', NULL, '127.0.0.1', '{"source":"sql/seed.sql"}'),
  (2, 'INCIDENT_UPDATED', 'incident', 3, '127.0.0.1', '{"oldStatus":"IN_PROGRESS","newStatus":"CONTAINED"}')
ON CONFLICT DO NOTHING;

INSERT INTO backup_runs (backup_type, storage_path, status) VALUES
  ('FULL', '/var/backups/energy-incidents/full-latest.dump', 'SUCCESS')
ON CONFLICT DO NOTHING;
