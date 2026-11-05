package com.fairroom.engine.model;

/**
 * Immutable pure-Java record representing a hostel room row from the Rooms CSV or MySQL table.
 */
public record RoomRecord(
        String roomId,
        String block,
        int floor,
        int capacity,
        boolean accessible
) {
}
