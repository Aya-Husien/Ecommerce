package com.ecommerce.inventory;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class StockRepository {

  private final JdbcClient jdbc;

  StockRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  Map<UUID, Integer> findAvailable(Collection<UUID> productIds) {
    Map<UUID, Integer> available = new HashMap<>();
    if (productIds.isEmpty()) {
      return available;
    }
    jdbc.sql("SELECT product_id, available FROM stock WHERE product_id IN (:ids)")
        .param("ids", productIds)
        .query(
            row -> {
              available.put(row.getObject("product_id", UUID.class), row.getInt("available"));
            });
    return available;
  }

  void setAvailable(UUID productId, int available) {
    jdbc.sql(
            """
            INSERT INTO stock (product_id, available) VALUES (:id, :available)
            ON CONFLICT (product_id) DO UPDATE SET available = excluded.available
            """)
        .param("id", productId)
        .param("available", available)
        .update();
  }

  boolean take(UUID productId, int quantity) {
    return jdbc.sql(
                """
                UPDATE stock SET available = available - :quantity
                WHERE product_id = :id AND available >= :quantity
                """)
            .param("id", productId)
            .param("quantity", quantity)
            .update()
        == 1;
  }

  void putBack(UUID productId, int quantity) {
    jdbc.sql("UPDATE stock SET available = available + :quantity WHERE product_id = :id")
        .param("id", productId)
        .param("quantity", quantity)
        .update();
  }
}
