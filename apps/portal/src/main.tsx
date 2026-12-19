import React from "react";
import ReactDOM from "react-dom/client";
import "@mch/core-ui/portal.css";
import "./modules/material/styles.css";
import PortalApp from "./PortalApp";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PortalApp />
  </React.StrictMode>
);
