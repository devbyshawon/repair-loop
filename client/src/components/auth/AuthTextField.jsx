import React from "react";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";

const AuthTextField = ({
    label,
    name,
    value,
    onChange,
    error,
    helperText,
    type = "text",
    icon,
    ...otherProps
}) => {
    return (
        <TextField
        fullWidth
        label={label}
        name={name}
        value={value}
        onChange={onChange}
        type={type}
        error={Boolean(error)}
        helperText={helperText}
        variant="outlined"
        size="medium"
        InputProps={{
            startAdornment: icon ? (
            <InputAdornment position="start">
                {icon}
            </InputAdornment>
            ) : undefined,
        }}
        {...otherProps}
        />
    );
};

export default AuthTextField;