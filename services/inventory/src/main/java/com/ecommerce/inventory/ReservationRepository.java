package com.ecommerce.inventory;

import java.util.TreeMap;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class ReservationRepository {

  private final JdbcClient jdbc;

  ReservationRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  boolean addReserved(UUID orderId) {
    return add(orderId, "reserved");
  }

  boolean addReleased(UUID orderId) {
    return add(orderId, "released");
  }

  boolean isReleased(UUID orderId) {
    return jdbc.sql("SELECT status = 'released' FROM reservations WHERE order_id = :orderId")
        .param("orderId", orderId)
        .query(Boolean.class)
        .single();
  }

  boolean markReleased(UUID orderId) {
    return jdbc.sql(
                """
                UPDATE reservations SET status = 'released'
                WHERE order_id = :orderId AND status = 'reserved'
                """)
            .param("orderId", orderId)
            .update()
        == 1;
  }

  void addItem(UUID orderId, UUID productId, int quantity) {
    jdbc.sql(
            """
            INSERT INTO reservation_items (order_id, product_id, quantity)
            VALUES (:orderId, :productId, :quantity)
            """)
        .param("orderId", orderId)
        .param("productId", productId)
        .param("quantity", quantity)
        .update();
  }

  TreeMap<UUID, Integer> findItems(UUID orderId) {
    TreeMap<UUID, Integer> items = new TreeMap<>();
    jdbc.sql("SELECT product_id, quantity FROM reservation_items WHERE order_id = :orderId")
        .param("orderId", orderId)
        .query(
            row -> {
              items.put(row.getObject("product_id", UUID.class), row.getInt("quantity"));
            });
    return items;
  }

  private boolean add(UUID orderId, String status) {
    return jdbc.sql(
                """
                INSERT INTO reservations (order_id, status) VALUES (:orderId, :status)
                ON CONFLICT (order_id) DO NOTHING
                """)
            .param("orderId", orderId)
            .param("status", status)
            .update()
        == 1;
  }
}
