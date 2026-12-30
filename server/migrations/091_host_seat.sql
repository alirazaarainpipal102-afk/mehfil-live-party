-- One seat for the host, and 8, 12, 16 or 24 more. Rooms made before keep the number they have.
INSERT INTO seat_layouts (seats) VALUES (9), (13), (17), (25) ON CONFLICT (seats) DO UPDATE SET enabled = true;
UPDATE seat_layouts SET enabled = false WHERE seats IN (8, 12, 16, 32);
