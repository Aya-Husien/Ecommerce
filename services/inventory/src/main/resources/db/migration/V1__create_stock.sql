CREATE TABLE stock (
  product_id uuid PRIMARY KEY,
  available integer NOT NULL CHECK (available >= 0)
);
