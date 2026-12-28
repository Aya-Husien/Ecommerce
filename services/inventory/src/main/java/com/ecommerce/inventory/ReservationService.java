package com.ecommerce.inventory;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

@Service
class ReservationService {

  private final StockRepository stock;
  private final ReservationRepository reservations;

  ReservationService(StockRepository stock, ReservationRepository reservations) {
    this.stock = stock;
    this.reservations = reservations;
  }

  @Transactional
  List<UUID> reserve(UUID orderId, TreeMap<UUID, Integer> items) {
    if (!reservations.addReserved(orderId)) {
      if (reservations.isReleased(orderId)) {
        throw new OrderReleasedException();
      }
      return List.of();
    }

    List<UUID> insufficient = new ArrayList<>();
    for (Map.Entry<UUID, Integer> item : items.entrySet()) {
      if (stock.take(item.getKey(), item.getValue())) {
        reservations.addItem(orderId, item.getKey(), item.getValue());
      } else {
        insufficient.add(item.getKey());
      }
    }
    if (!insufficient.isEmpty()) {
      TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
    }
    return insufficient;
  }

  @Transactional
  void release(UUID orderId) {
    if (reservations.addReleased(orderId) || !reservations.markReleased(orderId)) {
      return;
    }
    reservations.findItems(orderId).forEach(stock::putBack);
  }

  static class OrderReleasedException extends RuntimeException {}
}
