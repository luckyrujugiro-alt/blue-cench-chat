package com.bluecench.app;
/** Where the links report what happens. Every event is one JSON object. */
public interface Sink { void event(String json); }
