package com.ecommerce.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.ecommerce.inventory.v1.GetStockRequest;
import com.ecommerce.inventory.v1.InventoryServiceGrpc;
import com.ecommerce.inventory.v1.SetStockRequest;
import com.ecommerce.inventory.v1.StockItem;
import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import io.grpc.Status;
import java.util.List;
import java.util.UUID;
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
    String phone = UUID.randomUUID().toString();
    String cover = UUID.randomUUID().toString();
    setStock(phone, 5);
    setStock(phone, 3);
    setStock(cover, 0);

    assertThat(getStock(phone, cover)).containsExactly(item(phone, 3), item(cover, 0));
  }

  @Test
  void returnsZeroForAnUnknownProduct() {
    String unknown = UUID.randomUUID().toString();

    assertThat(getStock(unknown)).containsExactly(item(unknown, 0));
  }

  @Test
  void returnsNothingWhenNoProductIsAsked() {
    assertThat(getStock()).isEmpty();
  }

  @Test
  void rejectsNegativeStock() {
    assertInvalid(() -> setStock(UUID.randomUUID().toString(), -1));
  }

  @Test
  void rejectsAnInvalidProductId() {
    assertInvalid(() -> setStock("abc", 1));
    assertInvalid(() -> getStock("abc"));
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
    assertThatThrownBy(call::run)
        .satisfies(
            error ->
                assertThat(Status.fromThrowable(error).getCode())
                    .isEqualTo(Status.Code.INVALID_ARGUMENT));
  }
}
