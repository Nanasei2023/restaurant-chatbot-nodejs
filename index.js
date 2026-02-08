require("dotenv").config();

const express = require("express");
const app = express();
const Paystack = require("paystack-api");
const paystack = Paystack(process.env.PAYSTACK_SECRET_KEY);
app.use(express.static("public"));


const PORT = process.env.PORT || 3000;

app.use(express.json());

// =====================
// SESSION STORE
// =====================
const sessions = {};

function getSession(sessionId) {
  if (!sessions[sessionId]) {
    sessions[sessionId] = {
      state: "IDLE",
      currentOrder: [],
      orderHistory: [],
      pendingPayment: null,
    };
  }
  return sessions[sessionId];
}

// =====================
// MENU & HELPERS
// =====================
const restaurantMenu = [
  { id: 1, name: "Jollof Rice", price: 2500 },
  { id: 2, name: "Fried Rice", price: 3000 },
  { id: 3, name: "Pounded Yam & Egusi", price: 3500 },
  { id: 4, name: "Grilled Chicken", price: 4000 },
];

function orderMenu() {
  return restaurantMenu
    .map(item => `${item.id}. ${item.name} - ₦${item.price}`)
    .join("\n");
}

function calculateTotal(order) {
  return order.reduce((sum, item) => sum + item.price, 0);
}

function mainMenu() {
  return `
Select 1 to Place an order
Select 99 to checkout order
Select 98 to see order history
Select 97 to see current order
Select 0 to cancel order
`;
}

// =====================
// ROUTES
// =====================

app.get("/", (req, res) => {
  res.json({
    message: "Restaurant Chatbot API - In Progress",
  });
});

app.get("/payment-success", (req, res) => {
  res.json({
    message: "Payment successful. Thank you for your order!",
  });
});

// =====================
// CHATBOT ENDPOINT
// =====================
app.post("/chat", async (req, res) => {
  const { sessionId, message } = req.body;

  if (!sessionId || !message) {
    return res.status(400).json({
      error: "sessionId and message are required",
    });
  }

  const session = getSession(sessionId);
  const userInput = message.trim();

  if (!/^\d+$/.test(userInput)) {
    return res.json({
      botMessage: "Please enter a valid number.\n\n" + mainMenu(),
    });
  }

  // =====================
  // IDLE STATE
  // =====================
  if (session.state === "IDLE") {
    if (userInput === "1" && session.pendingPayment) {
      try {
        const payment = await paystack.transaction.initialize({
          email: "customer@test.com",
          amount: session.pendingPayment * 100,
          callback_url: `${process.env.BASE_URL}/payment-success`,
        });

        return res.json({
          botMessage: `Payment link generated.\nOpen this link to pay:\n${payment.data.authorization_url}`,
        });
      } 
      catch (error) {
  console.error("Paystack error:", error);

  return res.json({
    botMessage: "Payment initialization failed. Check server logs.",
  });
}
    }

    if (userInput === "1") {
      session.state = "ORDERING";
      return res.json({
        botMessage: `Select an item to add to your order:\n${orderMenu()}\n\nSelect 99 to checkout\nSelect 0 to cancel order`,
      });
    }

    if (userInput === "97") {
      if (session.currentOrder.length === 0) {
        return res.json({
          botMessage: "Your current order is empty.\n\n" + mainMenu(),
        });
      }

      return res.json({
        botMessage:
          "Current Order:\n" +
          session.currentOrder.map(item => item.name).join(", ") +
          `\nTotal: ₦${calculateTotal(session.currentOrder)}`,
      });
    }

    if (userInput === "98") {
      if (session.orderHistory.length === 0) {
        return res.json({
          botMessage: "No order history found.\n\n" + mainMenu(),
        });
      }

      const history = session.orderHistory
        .map(
          (order, index) =>
            `Order ${index + 1}:\nItems: ${order.items
              .map(i => i.name)
              .join(", ")}\nTotal: ₦${order.total}`,
        )
        .join("\n\n");

      return res.json({
        botMessage: history + "\n\n" + mainMenu(),
      });
    }

    if (userInput === "99") {
      return res.json({
        botMessage: "No order to place.\n\n" + mainMenu(),
      });
    }

    if (userInput === "0") {
      return res.json({
        botMessage: "No active order to cancel.\n\n" + mainMenu(),
      });
    }

    return res.json({ botMessage: mainMenu() });
  }

  // =====================
  // ORDERING STATE
  // =====================
  if (session.state === "ORDERING") {
    const selectedItem = restaurantMenu.find(
      item => item.id === Number(userInput),
    );

    if (selectedItem) {
      session.currentOrder.push(selectedItem);

      return res.json({
        botMessage: `${selectedItem.name} added to your order.\n\nCurrent Order:\n${session.currentOrder
          .map(item => item.name)
          .join(", ")}\n\nSelect another item or 99 to checkout`,
      });
    }

    if (userInput === "99") {
      if (session.currentOrder.length === 0) {
        session.state = "IDLE";
        return res.json({
          botMessage: "No order to place.\n\n" + mainMenu(),
        });
      }

      const total = calculateTotal(session.currentOrder);

      session.orderHistory.push({
        items: [...session.currentOrder],
        total,
        date: new Date().toISOString(),
      });

      session.currentOrder = [];
      session.pendingPayment = total;
      session.state = "IDLE";

      return res.json({
        botMessage: `Order placed successfully!
Total: ₦${total}

Select 1 to Pay Now
Select 0 to Cancel`,
      });
    }

    if (userInput === "0") {
      session.currentOrder = [];
      session.state = "IDLE";

      return res.json({
        botMessage: "Order cancelled.\n\n" + mainMenu(),
      });
    }

    return res.json({
      botMessage: "Invalid option.\n" + orderMenu(),
    });
  }
});

// =====================
// START SERVER
// =====================
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
