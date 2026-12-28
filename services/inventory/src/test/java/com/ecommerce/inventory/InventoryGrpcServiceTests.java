package com.ecommerce.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.ecommerce.inventory.v1.GetStockRequest;
import com.ecommerce.inventory.v1.InventoryServiceGrpc;
import com.ecommerce.inventory.v1.ReleaseRequest;
import com.ecommerce.inventory.v1.ReservationItem;
import com.ecommerce.inventory.v1.ReserveRequest;
import com.ecommerce.inventory.v1.ReserveResponse;
import com.ecommerce.inventory.v1.SetStockRequest;
import com.ecommerce.inventory.v1.StockItem;
import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import io.grpc.Status;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.grpc.test.autoconfigure.LocalGrpcServerPort;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@Testcontainers
@SpringBootTest(properties = "spring.grpc.server.port=0")
class InventoryGrpcServiceTests {

  @Container @ServiceConnection
  static final PostgreSQLContainer database = new PostgreSQLContainer("postgres:18-alpine");

  @LocalGrpcServerPort int port;

  private ManagedChannel channel;
  private InventoryServiceGrpc.InventoryServiceBlockingStub inventory;

  @BeforeEach
  void connect() {
    channel = ManagedChannelBuilder.forAddress("localhost", port).usePlaintext().build();
    inventory = InventoryServiceGrpc.newBlockingStub(channel);
  }

  @AfterEach
  void disconnect() {
    channel.shutdownNow();
  }

  @Test
  void returnsTheLastStockThatWasSet() {
    String phone = newId();
    String cover = newId();
    setStock(phone, 5);
    setStock(phone, 3);
    setStock(cover, 0);

    assertThat(getStock(phone, cover)).containsExactly(item(phone, 3), item(cover, 0));
  }

  @Test
  void returnsZeroForAnUnknownProduct() {
    String unknown = newId();

    assertThat(getStock(unknown)).containsExactly(item(unknown, 0));
  }

  @Test
  void returnsNothingWhenNoProductIsAsked() {
    assertThat(getStock()).isEmpty();
  }

  @Test
  void rejectsNegativeStock() {
    assertInvalid(() -> setStock(newId(), -1));
  }

  @Test
  void rejectsAnInvalidProductId() {
    assertInvalid(() -> setStock("abc", 1));
    assertInvalid(() -> getStock("abc"));
  }

  @Test
  void reservesEveryProductOfAnOrder() {
    String phone = productWith(5);
    String cover = productWith(3);

    assertThat(reserve(newId(), items(phone, 2, cover, 3)).getReserved()).isTrue();

    assertThat(getStock(phone, cover)).containsExactly(item(phone, 3), item(cover, 0));
  }

  @Test
  void reservesNothingWhenOneProductIsShort() {
    String phone = productWith(5);
    String cover = productWith(1);
    String unknown = newId();
    String order = newId();

    ReserveResponse response = reserve(order, items(phone, 2, cover, 2, unknown, 1));

    assertThat(response.getReserved()).isFalse();
    assertThat(response.getInsufficientList())
        .containsExactlyInAnyOrder(item(cover, 1), item(unknown, 0));
    assertThat(getStock(phone, cover)).containsExactly(item(phone, 5), item(cover, 1));

    setStock(cover, 2);
    assertThat(reserve(order, items(phone, 2, cover, 2)).getReserved()).isTrue();
  }

  @Test
  void reservesAndReleasesAnOrderOnlyOnce() {
    String phone = productWith(5);
    String order = newId();

    reserve(order, items(phone, 2));
    assertThat(reserve(order, items(phone, 2)).getReserved()).isTrue();
    assertThat(getStock(phone)).containsExactly(item(phone, 3));

    release(order);
    release(order);
    assertThat(getStock(phone)).containsExactly(item(phone, 5));
  }

  @Test
  void refusesAReservationThatArrivesAfterItsRelease() {
    String phone = productWith(5);
    String order = newId();
    release(order);

    assertStatus(Status.Code.FAILED_PRECONDITION, () -> reserve(order, items(phone, 1)));

    assertThat(getStock(phone)).containsExactly(item(phone, 5));
  }

  @Test
  void rejectsInvalidReservations() {
    String phone = productWith(5);

    assertInvalid(() -> reserve("abc", items(phone, 1)));
    assertInvalid(() -> reserve(newId(), List.of()));
    assertInvalid(() -> reserve(newId(), items(phone, 0)));
    assertInvalid(() -> reserve(newId(), items(phone, 1, phone, 1)));
    assertInvalid(() -> release("abc"));
    assertThat(getStock(phone)).containsExactly(item(phone, 5));
  }

  @Test
  void givesTheLastPieceToOneOfManySimultaneousOrders() throws Exception {
    String phone = productWith(1);

    List<Boolean> reserved =
        atTheSameMoment(20, i -> reserve(newId(), items(phone, 1)).getReserved());

    assertThat(reserved).containsOnlyOnce(true).hasSize(20);
    assertThat(getStock(phone)).containsExactly(item(phone, 0));
  }

  @Test
  void handlesSimultaneousOrdersThatListProductsInOppositeOrder() throws Exception {
    String phone = productWith(200);
    String cover = productWith(200);

    List<Boolean> reserved =
        atTheSameMoment(
            200,
            i ->
                reserve(newId(), i % 2 == 0 ? items(phone, 1, cover, 1) : items(cover, 1, phone, 1))
                    .getReserved());

    assertThat(reserved).containsOnly(true);
    assertThat(getStock(phone, cover)).containsExactly(item(phone, 0), item(cover, 0));
  }

  @Test
  void countsSimultaneousCopiesOfOneOrderOnce() throws Exception {
    String phone = productWith(20);
    String order = newId();

    atTheSameMoment(20, i -> reserve(order, items(phone, 1)));

    assertThat(getStock(phone)).containsExactly(item(phone, 19));
  }

  @Test
  void losesNoStockWhenReserveAndReleaseRace() throws Exception {
    String phone = productWith(20);
    List<String> orders = new ArrayList<>();
    for (int i = 0; i < 20; i++) {
      orders.add(newId());
    }

    List<Status.Code> results =
        atTheSameMoment(
            40,
            i -> {
              String order = orders.get(i / 2);
              Throwable error =
                  catchThrowable(
                      () -> {
                        if (i % 2 == 0) {
                          reserve(order, items(phone, 1));
                        } else {
                          release(order);
                        }
                      });
              return error == null ? Status.Code.OK : Status.fromThrowable(error).getCode();
            });

    assertThat(results).isSubsetOf(Status.Code.OK, Status.Code.FAILED_PRECONDITION);
    assertThat(getStock(phone)).containsExactly(item(phone, 20));
  }

  private interface Call<T> {
    T run(int index) throws Exception;
  }

  private static <T> List<T> atTheSameMoment(int count, Call<T> call) throws Exception {
    try (ExecutorService threads = Executors.newFixedThreadPool(count)) {
      CountDownLatch ready = new CountDownLatch(count);
      List<Future<T>> pending = new ArrayList<>();
      for (int i = 0; i < count; i++) {
        int index = i;
        Callable<T> task =
            () -> {
              ready.countDown();
              ready.await();
              return call.run(index);
            };
        pending.add(threads.submit(task));
      }
      List<T> results = new ArrayList<>();
      for (Future<T> result : pending) {
        results.add(result.get());
      }
      return results;
    }
  }

  private static String newId() {
    return UUID.randomUUID().toString();
  }

  private String productWith(int available) {
    String id = newId();
    setStock(id, available);
    return id;
  }

  private ReserveResponse reserve(String orderId, List<ReservationItem> items) {
    return inventory.reserve(
        ReserveRequest.newBuilder().setOrderId(orderId).addAllItems(items).build());
  }

  private void release(String orderId) {
    inventory.release(ReleaseRequest.newBuilder().setOrderId(orderId).build());
  }

  private static List<ReservationItem> items(Object... idsAndQuantities) {
    List<ReservationItem> items = new ArrayList<>();
    for (int i = 0; i < idsAndQuantities.length; i += 2) {
      items.add(
          ReservationItem.newBuilder()
              .setProductId((String) idsAndQuantities[i])
              .setQuantity((int) idsAndQuantities[i + 1])
              .build());
    }
    return items;
  }

  private void setStock(String productId, int available) {
    inventory.setStock(
        SetStockRequest.newBuilder().setProductId(productId).setAvailable(available).build());
  }

  private List<StockItem> getStock(String... productIds) {
    return inventory
        .getStock(GetStockRequest.newBuilder().addAllProductIds(List.of(productIds)).build())
        .getItemsList();
  }

  private static StockItem item(String productId, int available) {
    return StockItem.newBuilder().setProductId(productId).setAvailable(available).build();
  }

  private static void assertInvalid(Runnable call) {
    assertStatus(Status.Code.INVALID_ARGUMENT, call);
  }

  private static void assertStatus(Status.Code expected, Runnable call) {
    assertThatThrownBy(call::run)
        .satisfies(
            error -> assertThat(Status.fromThrowable(error).getCode()).isEqualTo(expected));
  }
}
